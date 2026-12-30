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

import type { Server } from 'node:http';
import type { BackstageCredentials } from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  TestDatabases,
} from '@backstage/backend-test-utils';
import { actionsRegistryServiceMock } from '@backstage/backend-test-utils/alpha';
import {
  halLink,
  OpenProjectClient,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import request from 'supertest';
import { component, startOpenProjectBackend } from '../__testUtils__/backend';
import { OpenProjectBrowser } from '../__testUtils__/OpenProjectBrowser';
import { OAuthClient } from './OAuthClient';
import { UserAuth } from './UserAuth';
import { UserTokenStore } from './UserTokenStore';

/**
 * Connects a user to the OpenProject test server, see
 * docker/openproject/setup.rb for the OAuth application and the people:
 *
 *   yarn openproject:up
 *   OPENPROJECT_TEST_URL=http://localhost:8080 yarn test --runInBand contract
 */
const baseUrl = process.env.OPENPROJECT_TEST_URL;
const describeWithServer = baseUrl ? describe : describe.skip;

/** The address that the OAuth application for the tests has. */
const PLUGIN_URL = 'http://localhost:7017/api/openproject';
const USER = 'user:default/mock';

jest.setTimeout(60_000);

describeWithServer('user authorization with an OpenProject server', () => {
  const databases = TestDatabases.create({ ids: ['SQLITE_3'] });
  const userAuthConfig = {
    authorizationUrl: `${baseUrl}/oauth/authorize`,
    tokenUrl: `${baseUrl}/oauth/token`,
    revocationUrl: `${baseUrl}/oauth/revoke`,
    clientId: 'local-development-client-tests',
    clientSecret: 'local-development-client-secret',
    encryptionKey: Buffer.alloc(32, 'k').toString('base64'),
  };
  const instance = {
    baseUrl: baseUrl!,
    token: 'local-development-bot-token',
  };
  const authorization = mockCredentials.user.header();
  const dana = new OpenProjectBrowser(baseUrl!);
  let admin: OpenProjectClient;
  /** Work packages to delete, because other tests count them. */
  const undo: number[] = [];

  beforeAll(async () => {
    admin = new OpenProjectClient({
      baseUrl: baseUrl!,
      token: 'local-development-admin-token',
    });
    await dana.signIn('dana', 'Local-development-1');
  });

  afterAll(async () => {
    for (const id of undo) {
      await fetch(`${baseUrl}/api/v3/work_packages/${id}`, {
        method: 'DELETE',
        headers: {
          authorization: `Basic ${btoa(
            'apikey:local-development-admin-token',
          )}`,
          'content-type': 'application/json',
        },
      });
    }
  });

  const nameOf = async (accessToken: string) =>
    (
      await new OpenProjectClient({
        baseUrl: baseUrl!,
        accessToken,
      }).getCurrentUser()
    ).name;

  /** Starts the plugin, and connects its user to the account of Dana. */
  const startConnected = async (
    options: Partial<Parameters<typeof startOpenProjectBackend>[0]> = {},
  ) => {
    const discovery = mockServices.discovery.mock({
      getExternalBaseUrl: async () => PLUGIN_URL,
    });
    const backend = await startOpenProjectBackend({
      instance: { ...instance, userAuth: userAuthConfig },
      identity: 'user',
      entities: [],
      services: [discovery.factory],
      ...options,
    });
    const server = backend.server as unknown as Server;
    const start = await request(server)
      .post('/api/openproject/auth/start')
      .set({ authorization });
    const { callback } = await dana.authorize(start.body.url);
    expect(callback.origin + callback.pathname).toBe(
      `${PLUGIN_URL}/auth/callback`,
    );
    await request(server)
      .get(`/api/openproject/auth/callback${callback.search}`)
      .set('cookie', start.get('set-cookie')!)
      .expect(200);
    return server;
  };

  it('connects a user, and disconnects', async () => {
    const server = await startConnected();
    const status = async () =>
      (
        await request(server)
          .get('/api/openproject/auth/status')
          .set({ authorization })
      ).body;
    expect(await status()).toEqual({
      status: 'connected',
      accountName: 'Dana Miller',
    });

    await request(server)
      .delete('/api/openproject/auth')
      .set({ authorization })
      .expect(204);
    expect(await status()).toEqual({ status: 'not_connected' });
  });

  it('uses the account of the user when a plugin calls for them', async () => {
    const actions = actionsRegistryServiceMock();
    await startConnected({
      actions,
      write: { enabled: true, allowedPlugins: ['scaffolder'] },
      entities: [
        component('api', { 'openproject.org/project': 'payment-api' }),
      ],
    });
    const callFor = (plugin: string) =>
      mockCredentials.user(USER, { actor: { subject: `plugin:${plugin}` } });
    const create = async (plugin: string) => {
      const { output } = await actions.invoke({
        id: 'test:create-work-package',
        input: { entityRef: 'component:api', subject: `Created by ${plugin}` },
        credentials: callFor(plugin),
      });
      const { id } = output as { id: number };
      undo.push(id);
      return halLink(await admin.getWorkPackage(id), 'author')?.title;
    };
    const list = (credentials: BackstageCredentials) =>
      actions.invoke({
        id: 'test:list-work-packages',
        input: { entityRef: 'component:api' },
        credentials,
      });

    expect(await create('ai-chat')).toBe('Dana Miller');
    expect(await create('scaffolder')).toBe('Backstage Bot');
    await expect(list(callFor('scaffolder'))).resolves.toBeDefined();
    // Reading needs a user, also for a plugin that may write as the bot.
    await expect(
      list(mockCredentials.service('plugin:scaffolder')),
    ).rejects.toThrow('this call has no user');
  });

  it('refreshes an expired token once for several requests', async () => {
    const db = await databases.init('SQLITE_3');
    const config = {
      ...userAuthConfig,
      scopes: ['api_v3'],
      storeRefreshToken: true,
      refreshIdleDays: 7,
      refreshMaxDays: 30,
    };
    const oauth = new OAuthClient({
      config,
      redirectUri: `${PLUGIN_URL}/auth/callback`,
      baseUrl: baseUrl!,
    });
    const refresh = jest.spyOn(oauth, 'refresh');
    const store = await UserTokenStore.create(
      mockServices.database({ knex: db }),
      'default',
    );
    const userAuth = new UserAuth({
      instance: { ...instance, name: 'default', cacheTtlMs: 0, pageSize: 50 },
      config,
      store,
      oauth,
      logger: mockServices.logger.mock(),
    });
    const { callback } = await dana.authorize(await userAuth.start(USER));
    const { state, code } = Object.fromEntries(callback.searchParams);
    await userAuth.finish({ state, code }, USER);
    const first = await userAuth.getAccessToken(USER);
    expect(await nameOf(first)).toBe('Dana Miller');

    await db('user_tokens').update({
      access_token_expires_at: new Date(0).toISOString(),
    });
    const tokens = await Promise.all(
      Array.from({ length: 5 }, () => userAuth.getAccessToken(USER)),
    );
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(new Set(tokens).size).toBe(1);
    expect(tokens[0]).not.toBe(first);
    expect(await nameOf(tokens[0])).toBe('Dana Miller');

    await userAuth.disconnect(USER);
    await expect(nameOf(tokens[0])).rejects.toMatchObject({ statusCode: 401 });
  });
});
