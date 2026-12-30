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
import {
  actionsRegistryServiceMock,
  type MockActionsRegistry,
} from '@backstage/backend-test-utils/alpha';
import type { JsonObject } from '@backstage/types';
import request from 'supertest';
import { component, startOpenProjectBackend } from './__testUtils__/backend';
import { collection, FakeOpenProject } from './__testUtils__/FakeOpenProject';
import { UserAuth } from './userAuth/UserAuth';

const BOT = `Basic ${btoa('apikey:bot-token')}`;
const API = { entityRef: 'component:default/api' };

const project = (id: number, identifier: string) => ({
  _type: 'Project',
  active: true,
  id,
  identifier,
  name: identifier,
  _links: {},
});
const workPackage = {
  _type: 'WorkPackage',
  id: 92,
  lockVersion: 1,
  subject: 'Add the refund endpoint',
  updatedAt: '2026-12-02T00:00:00Z',
  _embedded: { project: project(37, 'api') },
  _links: {
    project: { href: '/api/v3/projects/37', title: 'api' },
    status: { href: '/api/v3/statuses/1', title: 'New' },
  },
};

/** With `identity: user`: which account OpenProject sees. */
describe('the account of the user', () => {
  /** Only Dana sees the project `secret`. */
  const fake = new FakeOpenProject(({ method, url, authorization }) => {
    if (url.pathname === '/oauth/token') {
      return { access_token: 'dana', expires_in: 7200 };
    }
    switch (`${method} ${url.pathname.slice('/api/v3'.length)}`) {
      case 'GET /users/me':
        return { id: 6, name: 'Dana Miller' };
      case 'GET /projects':
        return collection([project(37, 'api')]);
      case 'GET /workspaces/api':
        return project(37, 'api');
      case 'GET /workspaces/secret':
        return authorization === 'Bearer dana'
          ? project(38, 'secret')
          : undefined;
      case 'GET /workspaces/37/types':
        return collection([{ id: 1, name: 'Task' }]);
      case 'GET /work_packages/92':
        return workPackage;
      case 'POST /workspaces/37/work_packages':
        return { ...workPackage, id: 120 };
      case 'POST /work_packages/92/form':
        return { _embedded: { schema: {} } };
      case 'POST /work_packages/92/activities':
        return { id: 501 };
      case 'GET /work_packages':
      case 'GET /relations':
      case 'GET /statuses':
      case 'GET /work_packages/92/activities':
        return collection([]);
      default:
        return undefined;
    }
  });
  let server: Server;
  let actions: MockActionsRegistry;

  const dana = 'user:default/dana';
  const robin = 'user:default/robin';
  const through = (plugin: string, userRef = dana) =>
    mockCredentials.user(userRef, { actor: { subject: `plugin:${plugin}` } });

  const get = (path: string, userRef = dana) =>
    request(server)
      .get(`/api/openproject/entity/component/default/${path}`)
      .set('authorization', mockCredentials.user.header(userRef));
  const invoke = (
    name: string,
    input: JsonObject,
    credentials: BackstageCredentials,
  ) => actions.invoke({ id: `test:${name}`, input, credentials });

  const connect = async (userRef: string) => {
    const started = await request(server)
      .post('/api/openproject/auth/start')
      .set('authorization', mockCredentials.user.header(userRef));
    const state = new URL(started.body.url).searchParams.get('state')!;
    await request(server)
      .get('/api/openproject/auth/callback')
      .query({ state, code: 'code' })
      .set('cookie', started.get('set-cookie')!)
      .expect(200);
    fake.requests.length = 0;
  };
  /** The accounts of the requests so far. */
  const accounts = () => [
    ...new Set(fake.requests.map(({ authorization }) => authorization)),
  ];
  const written = () => fake.requests.filter(({ method }) => method !== 'GET');

  let baseUrl: string;
  beforeAll(async () => {
    baseUrl = await fake.start();
  });
  afterAll(() => fake.stop());
  afterEach(() => jest.restoreAllMocks());

  beforeEach(async () => {
    fake.failWith = undefined;
    actions = actionsRegistryServiceMock();
    const annotated = (name: string) =>
      component(name, { 'openproject.org/project': name });
    const backend = await startOpenProjectBackend({
      instance: {
        baseUrl,
        token: 'bot-token',
        userAuth: {
          authorizationUrl: `${baseUrl}/oauth/authorize`,
          tokenUrl: `${baseUrl}/oauth/token`,
          revocationUrl: `${baseUrl}/oauth/revoke`,
          clientId: 'backstage',
          clientSecret: 'secret',
          encryptionKey: Buffer.alloc(32, 'k').toString('base64'),
        },
      },
      identity: 'user',
      entities: [annotated('api'), annotated('secret')],
      write: { enabled: true, allowedPlugins: ['scaffolder'] },
      actions,
    });
    server = backend.server as unknown as Server;
    await connect(dana);
  });

  it('reads as the user, and not without their authorization', async () => {
    expect((await get('api/summary')).status).toBe(200);
    expect(accounts()).toEqual(['Bearer dana']);

    const { status, body } = await get('api/summary', robin);
    expect(status).toBe(403);
    expect(body.error).toMatchObject({ code: 'not_connected' });
    expect(accounts()).toEqual(['Bearer dana']);
  });

  it('keeps what one user sees from another', async () => {
    jest
      .spyOn(UserAuth.prototype, 'getAccessToken')
      .mockImplementation(async userRef => userRef.split('/')[1]);

    expect((await get('secret/summary')).status).toBe(200);
    const { status, body } = await get('secret/summary', robin);

    expect(status).toBe(404);
    expect(body.error.message).toContain('or you have no access to it');
  });

  it('shows the change of one user to another at once', async () => {
    jest
      .spyOn(UserAuth.prototype, 'getAccessToken')
      .mockImplementation(async userRef => userRef.split('/')[1]);
    const readsOfRobin = () =>
      fake.requests.filter(
        ({ url, authorization }) =>
          url.pathname.endsWith('/work_packages/92') &&
          authorization === 'Bearer robin',
      ).length;
    await get('api/work-packages/92', robin).expect(200);
    await get('api/work-packages/92', robin);
    expect(readsOfRobin()).toBe(1);

    await invoke(
      'add-comment',
      { ...API, id: 92, comment: 'x' },
      mockCredentials.user(dana),
    );
    await get('api/work-packages/92', robin);

    expect(readsOfRobin()).toBe(2);
  });

  it.each([
    ['the user', mockCredentials.user(dana)],
    ['an agent for the user', through('ai-chat')],
  ])('writes for %s as the user, without a signature', async (_, caller) => {
    const { output } = await invoke(
      'create-work-package',
      { ...API, subject: 'x', description: 'All of it.' },
      caller,
    );

    expect(output).not.toHaveProperty('responsibleSet');
    expect(accounts()).toEqual(['Bearer dana']);
    expect(written()[0].body.description).toEqual({ raw: 'All of it.' });
    expect(written()[0].body._links).not.toHaveProperty('responsible');
  });

  it('writes for an allowed plugin as the bot, but reads as the user', async () => {
    await invoke(
      'create-work-package',
      { ...API, subject: 'x' },
      through('scaffolder'),
    );
    expect(accounts()).toEqual([BOT]);
    expect(written()[0].body.description.raw).toContain('_Created by');

    fake.requests.length = 0;
    await invoke('get-work-package', { id: 92 }, through('scaffolder'));
    expect(accounts()).toEqual(['Bearer dana']);
  });

  it('lets an allowed plugin without a user write, but not read', async () => {
    const scaffolder = mockCredentials.service('plugin:scaffolder');
    await invoke('create-work-package', { ...API, subject: 'x' }, scaffolder);
    expect(accounts()).toEqual([BOT]);

    fake.requests.length = 0;
    await expect(invoke('list-work-packages', API, scaffolder)).rejects.toThrow(
      'this call has no user',
    );
    await expect(
      invoke(
        'create-work-package',
        { ...API, subject: 'x' },
        mockCredentials.service('plugin:search'),
      ),
    ).rejects.toThrow('this call has no user');
    expect(fake.requests).toEqual([]);
  });

  it('tells a missing permission from an authorization that ended', async () => {
    fake.failWith = 403;
    expect((await get('api/summary')).body.error).toMatchObject({
      code: 'no_permission',
    });

    fake.failWith = 401;
    jest
      .spyOn(UserAuth.prototype, 'reject')
      .mockRejectedValueOnce(new Error('no database'));
    await expect(
      invoke(
        'add-comment',
        { ...API, id: 92, comment: 'x' },
        mockCredentials.user(dana),
      ),
    ).rejects.toMatchObject({ code: 'authorization_expired' });

    await get('api/summary');
    fake.failWith = undefined;
    expect((await get('api/summary')).body.error).toMatchObject({
      code: 'authorization_expired',
    });
  });
});
