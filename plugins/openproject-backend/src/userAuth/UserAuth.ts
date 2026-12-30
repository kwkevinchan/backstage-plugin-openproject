/*
 * Copyright 2026 The backstage-plugin-openproject Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { createHash, randomBytes } from 'node:crypto';
import type { LoggerService } from '@backstage/backend-plugin-api';
import { NotAllowedError, toError } from '@backstage/errors';
import {
  OpenProjectClient,
  type OpenProjectInstanceConfig,
  type OpenProjectUserAuthConfig,
  type UserAuthStatus,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { OpenProjectUnavailableError, UNREADABLE, withCode } from '../errors';
import { InvalidGrantError, type OAuthClient } from './OAuthClient';
import { TokenCipher } from './TokenCipher';
import type { LockedRow, UserTokenRow, UserTokenStore } from './UserTokenStore';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const STATE_LIFETIME = 10 * MINUTE;
/** A token that ends sooner than this is taken as expired. */
const EXPIRY_MARGIN = 30_000;
/** How exact `last_used_at` is, which counts days. */
const USED_INTERVAL = 60 * MINUTE;

const randomText = () => randomBytes(32).toString('base64url');

const isPast = (time: string, margin = 0) =>
  Date.parse(time) <= Date.now() + margin;

/** The user never connected OpenProject, or disconnected it. */
export const notConnectedError = () =>
  withCode(
    new NotAllowedError(
      'OpenProject is not connected. Open the OpenProject tab of an entity in Backstage and choose Connect, then try again.',
    ),
    'not_connected',
  );

/** The user has to allow Backstage again. */
export const authorizationExpiredError = () =>
  withCode(
    new NotAllowedError(
      'The OpenProject authorization has expired. Open the OpenProject tab of an entity in Backstage and choose Reconnect, then try again.',
    ),
    'authorization_expired',
  );

/** Why a user came back without the authorization, for the page to show. */
export class AuthorizationFailedError extends Error {
  constructor(
    readonly code: 'state_invalid' | 'other_browser' | 'denied' | 'failed',
    message: string,
    /** Page to go back to; without it the browser uses a popup. */
    readonly returnTo?: string,
  ) {
    super(message);
  }
}

/**
 * Lets users allow Backstage to act for them in OpenProject, and keeps their
 * tokens.
 */
export class UserAuth {
  private readonly cipher: TokenCipher;
  private readonly config: OpenProjectUserAuthConfig;

  constructor(
    private readonly options: {
      instance: OpenProjectInstanceConfig;
      config: OpenProjectUserAuthConfig;
      store: UserTokenStore;
      oauth: OAuthClient;
      logger: LoggerService;
    },
  ) {
    this.config = options.config;
    this.cipher = new TokenCipher(options.config.encryptionKey);
  }

  /** Returns the address to send the browser of the user to. */
  async start(userRef: string, returnTo?: string): Promise<string> {
    const { store, oauth } = this.options;
    // Now and not when the new tokens are there: an identity provider may end
    // the session that the old and the new ones share.
    await store.exclusive(userRef, locked => this.endPrevious(locked));
    const state = randomText();
    const codeVerifier = randomText();
    await store.addState({
      state,
      user_entity_ref: userRef,
      code_verifier: codeVerifier,
      return_to: returnTo ?? null,
      expires_at: new Date(Date.now() + STATE_LIFETIME).toISOString(),
    });
    return oauth.authorizationUrl({
      state,
      codeChallenge: createHash('sha256')
        .update(codeVerifier)
        .digest('base64url'),
    });
  }

  /**
   * Finishes what `start` began, with what the browser brings back.
   *
   * @throws AuthorizationFailedError when there is no token at the end.
   */
  async finish(
    answer: { state?: string; code?: string },
    /** The user of the browser, which has to be the one who started. */
    browserUserRef: string | undefined,
  ): Promise<{ returnTo?: string }> {
    const { store, oauth, instance, logger } = this.options;
    const started = answer.state && (await store.takeState(answer.state));
    if (!started || isPast(started.expires_at)) {
      throw new AuthorizationFailedError(
        'state_invalid',
        'This authorization is no longer valid. Start again in Backstage.',
      );
    }
    const returnTo = started.return_to ?? undefined;
    const userRef = started.user_entity_ref;
    if (browserUserRef !== userRef) {
      throw new AuthorizationFailedError(
        'other_browser',
        'Another user or another browser started this authorization. Start again in Backstage.',
        returnTo,
      );
    }
    if (!answer.code) {
      throw new AuthorizationFailedError(
        'denied',
        'OpenProject did not authorize Backstage.',
        returnTo,
      );
    }

    try {
      const tokens = await oauth.exchangeCode(
        answer.code,
        started.code_verifier,
      );
      const account = await new OpenProjectClient({
        baseUrl: instance.baseUrl,
        apiBaseUrl: instance.apiBaseUrl,
        accessToken: tokens.accessToken,
      }).getCurrentUser();
      const now = new Date().toISOString();
      await store.exclusive(userRef, async locked => {
        // Two that started at once, or a server that did not answer then.
        await this.endPrevious(locked);
        await locked.put({
          account_name: account.name,
          ...this.tokenFields(userRef, tokens),
          authorized_at: now,
          last_used_at: now,
          ended: null,
        });
      });
    } catch (error) {
      logger.error('A user could not connect OpenProject', toError(error));
      throw new AuthorizationFailedError(
        'failed',
        'OpenProject could not be connected. The log of the backend has the reason.',
        returnTo,
      );
    }
    return { returnTo };
  }

  async getStatus(userRef: string): Promise<UserAuthStatus> {
    const row = await this.options.store.get(userRef);
    if (!row || row.ended === 'disconnected') {
      return { status: 'not_connected' };
    }
    return {
      status:
        this.isAccessible(row) || this.canRefresh(row)
          ? 'connected'
          : 'expired',
      accountName: row.account_name,
    };
  }

  /**
   * Returns a token that works now.
   *
   * @throws NotAllowedError when the user has to connect or reconnect.
   */
  async getAccessToken(userRef: string): Promise<string> {
    const { store } = this.options;
    const row = await store.get(userRef);
    if (!row || row.ended === 'disconnected') throw notConnectedError();

    let token = this.isAccessible(row) ? this.openAccessToken(row) : undefined;
    if (!token && this.canRefresh(row)) token = await this.refresh(userRef);
    if (!token) {
      if (!row.ended && this.isTooOld(row)) {
        await store.exclusive(userRef, async locked => {
          const now = locked.row;
          if (now && !now.ended && this.isTooOld(now)) {
            await this.end(locked, 'expired');
          }
        });
      }
      throw authorizationExpiredError();
    }
    if (isPast(row.last_used_at, -USED_INTERVAL)) {
      await store.markUsed(userRef, new Date().toISOString());
    }
    return token;
  }

  /** Forgets the tokens of a user, here and at the server. */
  async disconnect(userRef: string): Promise<void> {
    await this.options.store.exclusive(userRef, async locked => {
      if (locked.row) await this.end(locked, 'disconnected');
    });
  }

  /** Gives up what nobody uses, and revokes what could not be revoked. */
  async cleanUp(): Promise<void> {
    const { store, logger } = this.options;
    await store.deleteStatesBefore(new Date().toISOString());
    for (const { user_entity_ref: userRef } of await store.listForCleanUp()) {
      try {
        await store.exclusive(userRef, async locked => {
          const { row } = locked;
          if (row?.ended) await this.end(locked, row.ended);
          else if (row?.refresh_token && !this.canRefresh(row)) {
            await this.end(locked, 'expired');
          }
        });
      } catch (error) {
        logger.error('Could not clean up a token', toError(error));
      }
    }
  }

  /** Several requests at once wait here for one new token. */
  private async refresh(userRef: string): Promise<string | undefined> {
    const { store, oauth, logger } = this.options;
    return store.exclusive(userRef, async locked => {
      const { row } = locked;
      if (!row || row.ended) return undefined;
      // The one before in the queue did it.
      if (this.isAccessible(row)) return this.openAccessToken(row);
      const refreshToken = this.open(row, 'refresh_token');
      if (!refreshToken) return undefined;
      try {
        const tokens = await oauth.refresh(refreshToken);
        await locked.update(this.tokenFields(userRef, tokens));
        return tokens.accessToken;
      } catch (error) {
        if (error instanceof InvalidGrantError) {
          await locked.update({
            access_token: null,
            refresh_token: null,
            ended: 'expired',
          });
          return undefined;
        }
        logger.error('Could not refresh a token', toError(error));
        throw new OpenProjectUnavailableError(UNREADABLE);
      }
    });
  }

  /**
   * Revokes what a new authorization would replace. An access token alone runs
   * out by itself, and as long as it is not revoked OpenProject does not ask
   * the user again.
   */
  private async endPrevious(locked: LockedRow): Promise<void> {
    const { row } = locked;
    if (row && (row.ended || row.refresh_token)) {
      await this.end(locked, row.ended ?? 'expired');
    }
  }

  /**
   * Revokes the tokens of the row and removes them. When the server does not
   * answer, they stay out of use until the next clean-up.
   */
  private async end(
    locked: LockedRow,
    reason: 'expired' | 'disconnected',
  ): Promise<void> {
    const { row } = locked;
    const token =
      this.open(row!, 'refresh_token') ??
      (row!.access_token_expires_at && isPast(row!.access_token_expires_at)
        ? undefined
        : this.openAccessToken(row!));
    if (token) {
      try {
        await this.options.oauth.revoke(token);
      } catch (error) {
        this.options.logger.warn('Could not revoke a token', toError(error));
        await locked.update({ ended: reason });
        return;
      }
    }
    if (reason === 'disconnected') await locked.delete();
    else {
      await locked.update({
        access_token: null,
        refresh_token: null,
        ended: reason,
      });
    }
  }

  private isAccessible(row: UserTokenRow): boolean {
    return (
      !row.ended &&
      row.access_token !== null &&
      !this.isTooOld(row) &&
      !(
        row.access_token_expires_at &&
        isPast(row.access_token_expires_at, EXPIRY_MARGIN)
      )
    );
  }

  private canRefresh(row: UserTokenRow): boolean {
    return (
      this.config.storeRefreshToken &&
      !row.ended &&
      row.refresh_token !== null &&
      !this.isTooOld(row)
    );
  }

  /** The limits are for refresh tokens; an access token has its own. */
  private isTooOld(row: UserTokenRow): boolean {
    const { refreshIdleDays, refreshMaxDays } = this.config;
    return (
      row.refresh_token !== null &&
      (isPast(row.last_used_at, -refreshIdleDays * DAY) ||
        isPast(row.authorized_at, -refreshMaxDays * DAY))
    );
  }

  private tokenFields(
    userRef: string,
    tokens: { accessToken: string; expiresAt?: Date; refreshToken?: string },
  ) {
    const { storeRefreshToken } = this.config;
    return {
      access_token: this.cipher.encrypt(
        tokens.accessToken,
        this.ownerOf(userRef, 'access_token'),
      ),
      access_token_expires_at: tokens.expiresAt?.toISOString() ?? null,
      refresh_token:
        storeRefreshToken && tokens.refreshToken
          ? this.cipher.encrypt(
              tokens.refreshToken,
              this.ownerOf(userRef, 'refresh_token'),
            )
          : null,
    };
  }

  private openAccessToken(row: UserTokenRow): string | undefined {
    return this.open(row, 'access_token');
  }

  private open(
    row: UserTokenRow,
    column: 'access_token' | 'refresh_token',
  ): string | undefined {
    const encrypted = row[column];
    if (encrypted === null) return undefined;
    try {
      return this.cipher.decrypt(
        encrypted,
        this.ownerOf(row.user_entity_ref, column),
      );
    } catch {
      // After a change of the encryption key the user has to reconnect.
      this.options.logger.warn(
        'A token in the database does not fit the encryption key',
      );
      return undefined;
    }
  }

  private ownerOf(userRef: string, column: string): string {
    return JSON.stringify([this.options.instance.name, userRef, column]);
  }
}
