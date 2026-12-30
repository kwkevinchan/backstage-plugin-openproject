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
import { mockCredentials } from '@backstage/backend-test-utils';
import type { Request } from 'express';
import request from 'supertest';
import { outsider, startOpenProjectBackend } from '../__testUtils__/backend';
import { isDelegated } from './delegated';

const ROUTE = '/api/openproject/auth';

describe('user authorization routes', () => {
  let server: Server;
  const authorization = mockCredentials.user.header();

  beforeAll(async () => {
    const backend = await startOpenProjectBackend({
      instance: {
        baseUrl: 'https://openproject.example.com',
        token: 'bot-token',
        userAuth: {
          authorizationUrl: 'https://openproject.example.com/oauth/authorize',
          tokenUrl: 'https://openproject.example.com/oauth/token',
          revocationUrl: 'https://openproject.example.com/oauth/revoke',
          clientId: 'backstage',
          clientSecret: 'secret',
          encryptionKey: Buffer.alloc(32, 'k').toString('base64'),
        },
      },
      identity: 'user',
      entities: [],
    });
    server = backend.server as unknown as Server;
  });

  const start = (returnTo?: unknown) =>
    request(server)
      .post(`${ROUTE}/start`)
      .set({ authorization })
      .send({ returnTo });
  const stateOf = (response: request.Response) =>
    new URL(response.body.url).searchParams.get('state')!;

  it.each([
    ['a plugin', mockCredentials.service.header()],
    [
      'a plugin for the user',
      `Bearer ${mockCredentials.user.token('user:default/mock', {
        actor: { subject: 'plugin:other' },
      })}`,
    ],
  ])('does not let %s connect or disconnect', async (_, header) => {
    const headers = { authorization: header };
    expect(
      (await request(server).post(`${ROUTE}/start`).set(headers)).status,
    ).toBe(403);
    expect((await request(server).delete(ROUTE).set(headers)).status).toBe(403);
  });

  it.each([
    ['of the user', { typ: 'vnd.backstage.user' }, {}, false],
    ['of a plugin', { typ: 'vnd.backstage.plugin' }, {}, true],
    [
      'with delegated',
      { typ: 'vnd.backstage.user' },
      { delegated: true },
      true,
    ],
    ['with obo', {}, { obo: 'token' }, true],
  ])('sees whether a token %s is delegated', (_, header, payload, expected) => {
    const token = [header, payload]
      .map(part => Buffer.from(JSON.stringify(part)).toString('base64url'))
      .concat('signature')
      .join('.');
    expect(
      isDelegated(
        { get: () => `Bearer ${token}` } as unknown as Request,
        mockCredentials.user() as BackstageCredentials,
      ),
    ).toBe(expected);
  });

  it.each([
    'https://evil.example.com',
    '//evil.example.com',
    '/\\evil.example.com',
    '/\t/evil.example.com',
    'catalog',
    ['/catalog'],
  ])('does not go back to %j', async returnTo => {
    expect((await start(returnTo)).status).toBe(400);
  });

  it('tells only the app how a popup ended', async () => {
    const started = await start();
    const callback = () =>
      request(server)
        .get(`${ROUTE}/callback`)
        .query({ state: stateOf(started), error: 'access_denied' })
        .set('cookie', started.get('set-cookie')!);

    const page = await callback();
    expect(page.status).toBe(400);
    expect(page.text).toContain('data-origin="http://localhost:3000"');
    expect(page.text).toContain('denied');
    expect(page.get('content-security-policy')).toMatch(
      /^default-src 'none'; frame-ancestors 'none'; script-src 'sha256-[^']+'$/,
    );
    // The state is used up.
    expect((await callback()).text).toContain('state_invalid');
  });

  it('refuses the browser of another user', async () => {
    const page = await request(server)
      .get(`${ROUTE}/callback`)
      .query({ state: stateOf(await start()), code: 'code' })
      .set(
        'cookie',
        mockCredentials.limitedUser.cookie(outsider.principal.userEntityRef),
      );
    expect(page.text).toContain('other_browser');
  });

  it('goes back to the page without a popup', async () => {
    const started = await start('/catalog/default/component/api');
    const page = await request(server)
      .get(`${ROUTE}/callback`)
      .query({ state: stateOf(started) })
      .set('cookie', started.get('set-cookie')!);
    expect(page.text).toContain(
      'href="http://localhost:3000/catalog/default/component/api"',
    );
    expect(page.text).not.toContain('<script>');
  });
});
