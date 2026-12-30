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

import type {
  AuthService,
  BackstageCredentials,
} from '@backstage/backend-plugin-api';
import { InputError, NotAllowedError, toError } from '@backstage/errors';
import {
  OpenProjectClient,
  type OpenProjectConfig,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import type { Author, AuthorReader } from './author';
import type { OpenProjectSource } from './OpenProjectSource';
import type { UserAuth } from './userAuth';

/** The account for a write. */
export interface WriteAccount {
  source: OpenProjectSource;
  /** Who is behind the write. Only when the bot does it. */
  author?: Author;
}

/**
 * Chooses the account that OpenProject sees. With `identity: bot` it is always
 * the bot. With `identity: user` it is the user, also when another plugin
 * calls for them; only the plugins in `write.allowedPlugins` write as the bot.
 */
export class Accounts {
  constructor(
    private readonly options: {
      auth: AuthService;
      identity: OpenProjectConfig['identity'];
      bot: OpenProjectSource;
      authors: AuthorReader;
      /** Always there with `identity: user`. */
      userAuth?: UserAuth;
    },
  ) {}

  /**
   * @throws NotAllowedError when there is no user, or when they did not allow
   * Backstage to act for them.
   */
  async forRead(credentials: BackstageCredentials): Promise<OpenProjectSource> {
    return this.options.identity === 'user'
      ? this.ofUser(credentials)
      : this.options.bot;
  }

  /** @throws NotAllowedError when the caller may not write. */
  async forWrite(
    credentials: BackstageCredentials,
    /** Reference of the user that a plugin acts for. */
    responsible?: string,
  ): Promise<WriteAccount> {
    const { identity, bot, authors } = this.options;
    if (identity === 'bot' || authors.isAllowedPlugin(credentials)) {
      return {
        source: bot,
        author: await authors.read(credentials, responsible),
      };
    }
    if (responsible !== undefined) {
      throw new InputError(
        'Only a plugin in openproject.write.allowedPlugins can name who is responsible',
      );
    }
    return { source: await this.ofUser(credentials) };
  }

  private async ofUser(
    credentials: BackstageCredentials,
  ): Promise<OpenProjectSource> {
    const { auth, bot } = this.options;
    const userAuth = this.options.userAuth!;
    if (!auth.isPrincipal(credentials, 'user')) {
      throw new NotAllowedError(
        'OpenProject is used with the account of a user, and this call has no user',
      );
    }
    const { userEntityRef: userRef } = credentials.principal;
    const accessToken = await userAuth.getAccessToken(userRef);
    const client = new OpenProjectClient({
      baseUrl: bot.instance.baseUrl,
      apiBaseUrl: bot.instance.apiBaseUrl,
      accessToken,
      fetch: async (url, init) => {
        const response = await fetch(url, init);
        if (response.status === 401) {
          // The answer counts, also when this could not be written down.
          await userAuth.reject(userRef, accessToken).catch(error => {
            bot.logger.warn('Could not give up a token', toError(error));
          });
        }
        return response;
      },
    });
    return bot.as(userRef, client);
  }
}
