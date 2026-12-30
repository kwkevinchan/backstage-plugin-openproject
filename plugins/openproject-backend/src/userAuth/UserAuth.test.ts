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

import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { OpenProjectClient } from '@kwkevinchan/backstage-plugin-openproject-common';
import { InvalidGrantError, type OAuthClient } from './OAuthClient';
import { UserAuth } from './UserAuth';
import { UserTokenStore } from './UserTokenStore';

const DANA = 'user:default/dana';
const ROBIN = 'user:default/robin';
const LONG_AGO = new Date(0).toISOString();

describe('UserAuth', () => {
  const databases = TestDatabases.create({ ids: ['SQLITE_3'] });

  const setup = async (options: { storeRefreshToken?: boolean } = {}) => {
    const db = await databases.init('SQLITE_3');
    let count = 0;
    const nextTokens = async () => {
      count += 1;
      return {
        accessToken: `access-${count}`,
        refreshToken: `refresh-${count}`,
        expiresAt: new Date(Date.now() + 3_600_000),
      };
    };
    const oauth = {
      authorizationUrl: jest.fn(({ state }: { state: string }) => state),
      exchangeCode: jest.fn(nextTokens),
      refresh: jest.fn(nextTokens),
      revoke: jest.fn(async (_token: string) => {}),
    };
    const userAuth = new UserAuth({
      instance: {
        name: 'default',
        baseUrl: 'https://openproject.example.com',
        token: 'bot-token',
        cacheTtlMs: 0,
        pageSize: 50,
      },
      config: {
        authorizationUrl: 'https://openproject.example.com/oauth/authorize',
        tokenUrl: 'https://openproject.example.com/oauth/token',
        revocationUrl: 'https://openproject.example.com/oauth/revoke',
        clientId: 'backstage',
        clientSecret: 'secret',
        scopes: ['api_v3'],
        encryptionKey: Buffer.alloc(32, 'k').toString('base64'),
        storeRefreshToken: options.storeRefreshToken ?? true,
        refreshIdleDays: 7,
        refreshMaxDays: 30,
      },
      store: await UserTokenStore.create(
        mockServices.database({ knex: db }),
        'default',
      ),
      oauth: oauth as unknown as OAuthClient,
      logger: mockServices.logger.mock(),
    });
    const connect = async () =>
      userAuth.finish({ state: await userAuth.start(DANA), code: 'c' }, DANA);
    return { db, oauth, userAuth, connect };
  };

  beforeEach(() => {
    jest
      .spyOn(OpenProjectClient.prototype, 'getCurrentUser')
      .mockResolvedValue({ name: 'Dana Miller' } as never);
  });
  afterEach(() => jest.restoreAllMocks());

  it('takes a state once, in time, and from the user who started', async () => {
    const { db, userAuth } = await setup();

    const state = await userAuth.start(DANA);
    await userAuth.finish({ state, code: 'c' }, DANA);
    await expect(
      userAuth.finish({ state, code: 'c' }, DANA),
    ).rejects.toMatchObject({ code: 'state_invalid' });

    const late = await userAuth.start(DANA);
    await db('user_auth_states').update({ expires_at: LONG_AGO });
    await expect(
      userAuth.finish({ state: late, code: 'c' }, DANA),
    ).rejects.toMatchObject({ code: 'state_invalid' });

    for (const browserUser of [ROBIN, undefined]) {
      await expect(
        userAuth.finish(
          { state: await userAuth.start(DANA), code: 'c' },
          browserUser,
        ),
      ).rejects.toMatchObject({ code: 'other_browser' });
    }
  });

  it.each(['last_used_at', 'authorized_at'])(
    'revokes a refresh token that is too old by %s when it is used',
    async column => {
      const { db, oauth, userAuth, connect } = await setup();
      await connect();
      await db('user_tokens').update({ [column]: LONG_AGO });

      await expect(userAuth.getAccessToken(DANA)).rejects.toMatchObject({
        code: 'authorization_expired',
      });

      expect(oauth.revoke.mock.calls).toEqual([['refresh-1']]);
      expect(await db('user_tokens').first()).toMatchObject({
        access_token: null,
        refresh_token: null,
        ended: 'expired',
      });
    },
  );

  it('revokes what a new authorization replaces, before the user leaves', async () => {
    const { oauth, userAuth, connect } = await setup();
    await connect();
    oauth.revoke.mockRejectedValueOnce(new Error('unreachable'));
    await userAuth.disconnect(DANA);
    expect(await userAuth.getStatus(DANA)).toEqual({ status: 'not_connected' });

    const state = await userAuth.start(DANA);
    expect(oauth.revoke.mock.calls).toEqual([['refresh-1'], ['refresh-1']]);

    await userAuth.finish({ state, code: 'c' }, DANA);
    expect(oauth.revoke).toHaveBeenCalledTimes(2);
    expect(await userAuth.getAccessToken(DANA)).toBe('access-2');
  });

  it('revokes the first of two authorizations that started at once', async () => {
    const { oauth, userAuth } = await setup();
    const states = [await userAuth.start(DANA), await userAuth.start(DANA)];
    for (const state of states) {
      await userAuth.finish({ state, code: 'c' }, DANA);
    }

    expect(oauth.revoke.mock.calls).toEqual([['refresh-1']]);
    expect(await userAuth.getAccessToken(DANA)).toBe('access-2');
  });

  it('leaves an access token alone that ran out without a refresh token', async () => {
    const { db, oauth, userAuth, connect } = await setup({
      storeRefreshToken: false,
    });
    await connect();
    await db('user_tokens').update({ access_token_expires_at: LONG_AGO });
    await expect(userAuth.getAccessToken(DANA)).rejects.toMatchObject({
      code: 'authorization_expired',
    });

    await connect();

    expect(oauth.revoke).not.toHaveBeenCalled();
    expect(await userAuth.getAccessToken(DANA)).toBe('access-2');
  });

  it('revokes in the clean-up what could not be revoked before', async () => {
    const { db, oauth, userAuth, connect } = await setup();
    await connect();
    oauth.revoke.mockRejectedValueOnce(new Error('unreachable'));
    await userAuth.disconnect(DANA);

    await userAuth.cleanUp();

    expect(oauth.revoke).toHaveBeenCalledTimes(2);
    expect(await db('user_tokens').first()).toBeUndefined();
  });

  it('refreshes once for several requests, until the server refuses', async () => {
    const { db, oauth, userAuth, connect } = await setup();
    await connect();
    const expire = () =>
      db('user_tokens').update({ access_token_expires_at: LONG_AGO });

    await expire();
    expect(
      await Promise.all([
        userAuth.getAccessToken(DANA),
        userAuth.getAccessToken(DANA),
      ]),
    ).toEqual(['access-2', 'access-2']);
    expect(oauth.refresh.mock.calls).toEqual([['refresh-1']]);

    await expire();
    oauth.refresh.mockRejectedValueOnce(new InvalidGrantError());
    await expect(userAuth.getAccessToken(DANA)).rejects.toMatchObject({
      code: 'authorization_expired',
    });
    expect(await userAuth.getStatus(DANA)).toMatchObject({ status: 'expired' });
  });
});
