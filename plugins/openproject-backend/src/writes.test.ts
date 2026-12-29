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
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import {
  actionsRegistryServiceMock,
  type MockActionsRegistry,
} from '@backstage/backend-test-utils/alpha';
import type { Entity } from '@backstage/catalog-model';
import type { JsonObject } from '@backstage/types';
import request from 'supertest';
import {
  component,
  outsider,
  projectResource,
  startOpenProjectBackend,
} from './__testUtils__/backend';
import {
  collection,
  FakeError,
  FakeOpenProject,
  type FakeRequest,
} from './__testUtils__/FakeOpenProject';

const PROJECTS = [
  { id: 37, identifier: 'api', name: 'API' },
  { id: 38, identifier: 'web', name: 'Web' },
  { id: 39, identifier: 'other', name: 'Other' },
].map(project => ({ _type: 'Project', active: true, _links: {}, ...project }));
const STATUSES = [
  { id: 1, name: 'New', isClosed: false },
  { id: 7, name: 'In progress', isClosed: false },
  { id: 12, name: 'Closed', isClosed: true },
];

const link = (type: string, id: number, title: string) => ({
  href: `/api/v3/${type}/${id}`,
  title,
});

const violation = (attribute: string, message: string) => ({
  _type: 'Error',
  errorIdentifier:
    'urn:openproject-org:api:v3:errors:PropertyConstraintViolation',
  message,
  _embedded: { details: { attribute } },
});

const workPackage = (id: number, project: (typeof PROJECTS)[number]) => ({
  _type: 'WorkPackage',
  id,
  lockVersion: 3,
  subject: 'Add the refund endpoint',
  description: {
    format: 'markdown',
    raw: '',
    html: `<p>First &amp; <b>last</b></p><p>${'x'.repeat(5000)}</p>`,
  },
  updatedAt: '2026-12-02T00:00:00Z',
  _embedded: { project },
  _links: {
    project: link('projects', project.id, project.name),
    type: link('types', 4, 'Feature'),
    status: link('statuses', 1, 'New'),
    updateImmediately: { href: `/api/v3/work_packages/${id}` },
  },
});

/** 92 is in api, 93 in web, 94 in a project that no entity names. */
const WORK_PACKAGES = [92, 93, 94].map((id, index) =>
  workPackage(id, PROJECTS[index]),
);

const dana = { _type: 'User', id: 6, name: 'Dana', email: 'dana@example.com' };

describe('writes', () => {
  /** Changes the answer to single requests. */
  let override: (sent: FakeRequest) => object | undefined;

  const fake = new FakeOpenProject(sent => {
    const { method, url } = sent;
    const path = url.pathname.slice('/api/v3'.length);
    const special = override(sent);
    if (special) return special;

    const project = PROJECTS.find(
      ({ id, identifier }) =>
        path.startsWith(`/workspaces/${id}/`) ||
        path === `/workspaces/${identifier}`,
    );
    if (path === '/projects') {
      return method === 'POST'
        ? { ...PROJECTS[0], id: 50, identifier: sent.body.identifier }
        : collection(PROJECTS);
    }
    if (method === 'POST' && path.endsWith('/form')) {
      return {
        _embedded: {
          schema: {
            status: { _embedded: { allowedValues: STATUSES.slice(0, 2) } },
          },
        },
      };
    }
    if (method === 'POST' && path.endsWith('/activities')) return { id: 501 };
    if (method === 'POST' && project) {
      const created = workPackage(120, project);
      const { responsible } = sent.body._links;
      return { ...created, _links: { ...created._links, responsible } };
    }
    if (method === 'PATCH') {
      const status = STATUSES.find(({ id }) =>
        sent.body._links.status.href.endsWith(`/${id}`),
      )!;
      return { _links: { status: link('statuses', status.id, status.name) } };
    }
    if (project && path.endsWith('/types')) {
      return collection([
        { id: 1, name: 'Task' },
        { id: 7, name: 'Bug' },
      ]);
    }
    if (project) return project;
    switch (path) {
      case '/statuses':
        return collection(STATUSES);
      case '/principals':
        return collection([
          { ...dana, id: 9, email: 'old-dana@example.com' },
          dana,
        ]);
      case '/relations':
        return collection([]);
      case '/work_packages':
        return collection(
          url.searchParams.get('filters')!.includes('"parent"')
            ? Array.from({ length: 30 }, (_, index) => ({
                id: 200 + index,
                subject: `Part ${index}`,
                _links: {},
              }))
            : WORK_PACKAGES.filter(({ _embedded: { project: own } }) =>
                url.searchParams.get('filters')!.includes(`"${own.id}"`),
              ),
        );
      default:
        if (path.endsWith('/activities')) {
          return collection(
            Array.from({ length: 7 }, (_, index) => ({
              id: index,
              internal: index === 6,
              comment: {
                raw: 'x',
                html: `<p>Comment ${index} ${'y'.repeat(1500)}</p>`,
              },
              details: [],
              createdAt: '2026-12-01T00:00:00Z',
              _links: {},
            })),
          );
        }
        return WORK_PACKAGES.find(({ id }) => path === `/work_packages/${id}`);
    }
  });

  let baseUrl: string;
  let server: Server;
  let actions: MockActionsRegistry;
  const actionsLogger = mockServices.logger.mock();

  const user = mockCredentials.user('user:default/dana');
  const stranger = mockCredentials.user('user:default/stranger');
  const temporal = mockCredentials.service('plugin:temporal');

  const start = async (write?: JsonObject) => {
    const annotated = (name: string, value: string): Entity =>
      component(name, { 'openproject.org/project': value });
    actions = actionsRegistryServiceMock({ logger: actionsLogger });
    const backend = await startOpenProjectBackend({
      instance: { baseUrl, token: 'bot-token' },
      entities: [
        annotated('api', 'api'),
        annotated('both', 'api,web'),
        {
          ...annotated('suite', 'web'),
          relations: [{ type: 'trackedIn', targetRef: 'resource:default/web' }],
        },
        projectResource('web', 'api'),
        projectResource('api'),
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'User',
          metadata: { name: 'dana', namespace: 'default' },
          spec: {
            profile: { displayName: 'Dana *M*', email: 'Dana@example.com' },
          },
        },
      ],
      write,
      actions,
    });
    server = backend.server as unknown as Server;
  };

  const invoke = (
    name: string,
    input: JsonObject,
    credentials: BackstageCredentials = user,
  ) =>
    actions
      .invoke({ id: `test:${name}`, input, credentials })
      .then(({ output }) => output as JsonObject);

  const send = (
    method: 'post' | 'patch',
    path: string,
    body: object,
    principal = user,
  ) =>
    request(server)
      [method](`/api/openproject/entity/component/default/${path}`)
      .set(
        'authorization',
        mockCredentials.user.header(principal.principal.userEntityRef),
      )
      .send(body);

  /** The changes that reached OpenProject. */
  const written = () =>
    fake.requests.filter(
      ({ method, url }) => method !== 'GET' && !url.pathname.endsWith('/form'),
    );

  beforeAll(async () => {
    baseUrl = await fake.start();
  });
  afterAll(() => fake.stop());

  beforeEach(async () => {
    fake.requests.length = 0;
    override = () => undefined;
    fake.noAnswer = undefined;
    actionsLogger.warn.mockClear();
    await start({ enabled: true, allowedPlugins: ['temporal'] });
  });

  describe('when they are off', () => {
    it('has neither the actions nor the routes', async () => {
      await start();

      expect([...actions.actions.keys()].sort()).toEqual([
        'test:get-work-package',
        'test:list-work-packages',
      ]);
      expect(
        (await send('post', 'api/work-packages', { subject: 'x' })).status,
      ).toBe(404);
      expect(
        (await send('post', 'api/work-packages/92/comments', { comment: 'x' }))
          .status,
      ).toBe(404);
      expect(
        (await send('patch', 'api/work-packages/92/status', { status: 'New' }))
          .status,
      ).toBe(404);
      expect(written()).toEqual([]);
    });
  });

  describe('create', () => {
    it('makes the user accountable and names them', async () => {
      const { status, body } = await send('post', 'api/work-packages', {
        subject: ' Rotate the keys ',
        description: 'All of them.',
        type: 'bug',
        dueDate: '2027-01-05',
        notify: false,
      });

      expect(status).toBe(201);
      expect(body).toEqual({
        id: 120,
        url: `${baseUrl}/work_packages/120`,
        responsibleSet: true,
      });
      const [{ url, body: sent }] = written();
      expect(url.pathname).toBe('/api/v3/workspaces/37/work_packages');
      expect(url.searchParams.get('notify')).toBe('false');
      expect(sent).toEqual({
        subject: 'Rotate the keys',
        description: {
          raw: '_Created by Dana \\*M\\* through Backstage._\n\nAll of them.',
        },
        dueDate: '2027-01-05',
        _links: {
          type: { href: '/api/v3/types/7' },
          responsible: { href: '/api/v3/users/6' },
        },
      });
    });

    it('is a task that people hear about, by default', async () => {
      await invoke('create-work-package', {
        entityRef: 'component:default/api',
        subject: 'x',
      });

      const [{ url, body }] = written();
      expect(url.searchParams.get('notify')).toBe('true');
      expect(body._links.type.href).toBe('/api/v3/types/1');
    });

    describe('in a project without the type Task', () => {
      beforeEach(() => {
        override = ({ url }) =>
          url.pathname.endsWith('/types')
            ? collection([
                { id: 1, name: '任務' },
                { id: 7, name: '錯誤' },
              ])
            : undefined;
      });

      it('leaves the type to OpenProject', async () => {
        const { status } = await send('post', 'api/work-packages', {
          subject: 'x',
        });

        expect(status).toBe(201);
        expect(written()[0].body._links).not.toHaveProperty('type');
      });

      it('still refuses Task when asked for it', async () => {
        const { status, body } = await send('post', 'api/work-packages', {
          subject: 'x',
          type: 'Task',
        });

        expect(status).toBe(400);
        expect(body.error.message).toContain(
          "does not use the type 'Task'. It has: 任務, 錯誤",
        );
        expect(written()).toEqual([]);
      });
    });

    it('goes on without an accountable person that OpenProject does not know', async () => {
      const { body } = await send(
        'post',
        'api/work-packages',
        { subject: 'x' },
        stranger,
      );

      expect(body.responsibleSet).toBe(false);
      expect(written()[0].body._links.responsible).toBeUndefined();
      expect(written()[0].body.description.raw).toContain(
        'Created by stranger through Backstage',
      );
    });

    it('goes on when the person cannot be accountable', async () => {
      override = ({ method, url, body }) =>
        method === 'POST' &&
        url.pathname.endsWith('/work_packages') &&
        body._links.responsible
          ? new FakeError(422, violation('responsible', 'Not allowed'))
          : undefined;

      const { status, body } = await send('post', 'api/work-packages', {
        subject: 'x',
      });

      expect(status).toBe(201);
      expect(body.responsibleSet).toBe(false);
    });

    it('lets a plugin name the person', async () => {
      const input = { entityRef: 'component:default/api', subject: 'x' };

      expect(
        await invoke('create-work-package', input, temporal),
      ).toMatchObject({ responsibleSet: false });
      expect(written()[0].body.description.raw).toBe(
        '_Created by the plugin temporal through Backstage._',
      );

      expect(
        await invoke(
          'create-work-package',
          { ...input, responsible: 'user:default/dana' },
          temporal,
        ),
      ).toMatchObject({ responsibleSet: true });
      expect(written()[1].body.description.raw).toContain(
        'the plugin temporal for Dana',
      );

      await expect(
        invoke('create-work-package', {
          ...input,
          responsible: 'user:default/dana',
        }),
      ).rejects.toThrow('Only a plugin can name who is responsible');
      expect(written()).toHaveLength(2);
    });

    it('takes a subproject, and asks when there is a choice', async () => {
      await send('post', 'suite/work-packages', { subject: 'x' });
      expect(written()[0].url.pathname).toContain('/workspaces/38/');

      await send('post', 'suite/work-packages', {
        subject: 'x',
        project: 'api',
      });
      expect(written()[1].url.pathname).toContain('/workspaces/37/');

      const { status, body } = await send('post', 'both/work-packages', {
        subject: 'x',
      });
      expect(status).toBe(400);
      expect(body.error.message).toContain('name one of api, web');
    });

    it.each<[string, string, object, number, string]>([
      ['no subject', 'api', {}, 400, 'Invalid subject'],
      [
        'a wrong date',
        'api',
        { subject: 'x', dueDate: 'soon' },
        400,
        'Invalid dueDate: must be YYYY-MM-DD',
      ],
      [
        'a type of another project',
        'api',
        { subject: 'x', type: 'Epic' },
        400,
        "does not use the type 'Epic'. It has: Task, Bug",
      ],
      [
        'a project outside the entity',
        'api',
        { subject: 'x', project: 'web' },
        404,
        "Project 'web' not found",
      ],
      ['an unknown entity', 'gone', { subject: 'x' }, 404, 'Entity not found'],
    ])('refuses %s', async (_name, entity, body, status, message) => {
      const response = await send('post', `${entity}/work-packages`, body);

      expect(response.status).toBe(status);
      expect(response.body.error.message).toContain(message);
      expect(written()).toEqual([]);
    });

    it('passes on what OpenProject refuses', async () => {
      override = ({ method, url }) =>
        method === 'POST' && url.pathname.endsWith('/work_packages')
          ? new FakeError(422, {
              message: 'Multiple field constraints have been violated.',
              _embedded: {
                errors: [
                  violation('subject', 'Subject is taken.'),
                  violation('customField1', "Team can't be blank."),
                ],
              },
            })
          : undefined;

      const { status, body } = await send('post', 'api/work-packages', {
        subject: 'x',
      });

      expect(status).toBe(400);
      expect(body.error.message).toBe("Subject is taken. Team can't be blank.");
    });
  });

  describe('comments and statuses', () => {
    it('adds a comment', async () => {
      const { status, body } = await send(
        'post',
        'api/work-packages/92/comments',
        // The name comes from the sign-in, whatever the browser sends.
        { comment: 'Looks **good**', author: 'Robin', label: 'Robin' },
      );

      expect(status).toBe(201);
      expect(body).toEqual({
        activityId: 501,
        url: `${baseUrl}/work_packages/92/activity#comment-501`,
      });
      expect(written()[0].body).toEqual({
        comment: {
          raw: '_Commented by Dana \\*M\\* through Backstage._\n\nLooks **good**',
        },
      });
    });

    it('signs the comment of a plugin with its id', async () => {
      await invoke(
        'add-comment',
        { entityRef: 'component:default/api', id: 92, comment: 'It failed.' },
        temporal,
      );

      expect(written()[0].body).toEqual({
        comment: {
          raw: '_Commented by the plugin temporal through Backstage._\n\nIt failed.',
        },
      });
    });

    it('changes the status, by its name', async () => {
      const { status, body } = await send(
        'patch',
        'api/work-packages/92/status',
        { status: 'in progress' },
      );

      expect(status).toBe(200);
      expect(body).toEqual({ id: 92, status: 'In progress' });
      expect(written()[0].body).toEqual({
        lockVersion: 3,
        _links: { status: { href: '/api/v3/statuses/7' } },
      });
    });

    it('tells which statuses are possible', async () => {
      const { status, body } = await send(
        'patch',
        'api/work-packages/92/status',
        { status: 'Closed' },
      );

      expect(status).toBe(400);
      expect(body.error.message).toContain('Possible now: New, In progress');
      expect(written()).toEqual([]);
    });

    it('tells when somebody else was faster', async () => {
      override = ({ method }) =>
        method === 'PATCH'
          ? new FakeError(409, { message: 'Conflicting modifications.' })
          : undefined;

      const { status, body } = await send(
        'patch',
        'api/work-packages/92/status',
        { status: 'In progress' },
      );

      expect(status).toBe(409);
      expect(body.error.message).toBe('Conflicting modifications.');
    });

    it.each(['api/work-packages/93', 'suite/work-packages/94'])(
      'does not reach %s, outside the entity',
      async path => {
        expect(
          (await send('post', `${path}/comments`, { comment: 'x' })).status,
        ).toBe(404);
        expect(
          (await send('patch', `${path}/status`, { status: 'New' })).status,
        ).toBe(404);
        expect(written()).toEqual([]);
      },
    );

    it('limits them to one project when asked', async () => {
      const input = {
        entityRef: 'component:default/both',
        id: 92,
        comment: 'x',
      };

      await expect(
        invoke('add-comment', { ...input, project: 'web' }),
      ).rejects.toThrow('not found');
      expect(
        await invoke('add-comment', { ...input, project: 'api' }),
      ).toMatchObject({ activityId: 501 });
    });
  });

  it('shows a change at once', async () => {
    const get = (path: string) =>
      request(server)
        .get(`/api/openproject/entity/component/default/${path}`)
        .set('authorization', mockCredentials.user.header());
    const paths = [
      'api/work-packages/92',
      'api/work-packages/92/activities',
      'api/work-packages',
      'api/summary',
    ];
    const readAgain = async () => {
      const before = fake.requests.length;
      const fresh: string[] = [];
      for (const path of paths) {
        const count = fake.requests.length;
        await get(path);
        if (fake.requests.length > count) fresh.push(path);
      }
      expect(before).toBeGreaterThan(0);
      return fresh;
    };
    for (const path of paths) await get(path);
    expect(await readAgain()).toEqual([]);

    await send('patch', 'api/work-packages/92/status', { status: 'New' });

    expect(await readAgain()).toEqual(paths);
  });

  describe('a new project', () => {
    const input = {
      name: 'Orders',
      identifier: 'orders',
      parent: 'web',
      description: '*New*',
    };
    const scaffolder = mockCredentials.user('user:default/dana', {
      actor: { subject: 'plugin:scaffolder' },
    });

    beforeEach(() =>
      start({ enabled: true, allowedPlugins: ['temporal', 'scaffolder'] }),
    );

    it.each([
      ['a plugin', temporal],
      ['a plugin for a user', scaffolder],
    ])('is created by %s', async (_name, caller) => {
      expect(await invoke('create-project', input, caller)).toEqual({
        id: 50,
        identifier: 'orders',
        url: `${baseUrl}/projects/orders`,
      });

      expect(
        written().map(({ method, url, body }) => [method, url.pathname, body]),
      ).toEqual([
        [
          'POST',
          '/api/v3/projects',
          {
            name: 'Orders',
            identifier: 'orders',
            description: { raw: '*New*' },
            _links: { parent: { href: '/api/v3/projects/38' } },
          },
        ],
      ]);
    });

    it.each([
      ['a user', user, 'Only a plugin can do this'],
      ['nobody', mockCredentials.none(), 'Only a plugin can do this'],
      [
        'another plugin',
        mockCredentials.service('plugin:search'),
        "'search' is not in openproject.write.allowedPlugins",
      ],
      [
        'another plugin for a user',
        mockCredentials.user('user:default/dana', {
          actor: { subject: 'plugin:ai-chat' },
        }),
        "'ai-chat' is not in openproject.write.allowedPlugins",
      ],
    ])('is not created by %s', async (_name, caller, message) => {
      await expect(invoke('create-project', input, caller)).rejects.toThrow(
        message,
      );
      expect(fake.requests).toEqual([]);
    });

    it('needs a parent that is there', async () => {
      await expect(
        invoke('create-project', { ...input, parent: 'gone' }, scaffolder),
      ).rejects.toThrow("OpenProject project 'gone' not found");
      expect(written()).toEqual([]);
    });

    it('passes on what OpenProject refuses', async () => {
      override = ({ method }) =>
        method === 'POST'
          ? new FakeError(
              422,
              violation('identifier', 'Identifier has already been taken.'),
            )
          : undefined;

      await expect(invoke('create-project', input, scaffolder)).rejects.toThrow(
        'Identifier has already been taken.',
      );
    });
  });

  describe('the log', () => {
    const refuse = (error: FakeError) => {
      override = ({ method }) => (method === 'POST' ? error : undefined);
    };
    const createProject = () =>
      invoke(
        'create-project',
        { name: 'Orders', identifier: 'orders' },
        temporal,
      );

    it('says on one line why an action refused a call', async () => {
      refuse(
        new FakeError(
          422,
          violation('identifier', 'Identifier has\nalready been taken.'),
        ),
      );

      await expect(createProject()).rejects.toThrow('Identifier has');
      expect(actionsLogger.warn.mock.calls).toEqual([
        ["Action 'create-project' failed: Identifier has already been taken."],
      ]);
    });

    it('also has the reason of an action that reads', async () => {
      await expect(invoke('get-work-package', { id: 94 })).rejects.toThrow();
      expect(actionsLogger.warn).toHaveBeenCalledWith(
        "Action 'get-work-package' failed: Work package #94 not found",
      );
    });

    it('does not repeat a failure of OpenProject', async () => {
      refuse(new FakeError(500, {}));

      await expect(createProject()).rejects.toThrow('did not confirm');
      expect(actionsLogger.warn).not.toHaveBeenCalled();
    });

    it('is quiet about a call that worked', async () => {
      await createProject();
      expect(actionsLogger.warn).not.toHaveBeenCalled();
    });
  });

  describe('without an answer', () => {
    const changes: [string, 'post' | 'patch', string, object][] = [
      ['a new work package', 'post', 'api/work-packages', { subject: 'x' }],
      ['a comment', 'post', 'api/work-packages/92/comments', { comment: 'x' }],
      [
        'a new status',
        'patch',
        'api/work-packages/92/status',
        { status: 'In progress' },
      ],
    ];
    const isChange = ({ method, url }: FakeRequest) =>
      method !== 'GET' && !url.pathname.endsWith('/form');
    const listAll = () =>
      request(server)
        .get('/api/openproject/entity/component/default/api/work-packages')
        .set('authorization', mockCredentials.user.header());

    afterEach(() => jest.restoreAllMocks());

    describe.each(['close', 'silence', 'proxy'] as const)('(%s)', kind => {
      it.each(changes)(
        'says that %s may be there, and shows no address',
        async (_name, method, path, body) => {
          const timeout = AbortSignal.timeout.bind(AbortSignal);
          jest
            .spyOn(AbortSignal, 'timeout')
            .mockImplementation(ms => timeout(ms === 30_000 ? 500 : ms));
          await listAll();
          if (kind === 'proxy') {
            override = sent =>
              isChange(sent) ? new FakeError(504, {}) : undefined;
          } else {
            fake.noAnswer = sent => (isChange(sent) ? kind : undefined);
          }

          const response = await send(method, path, body);

          expect(response.status).toBe(502);
          expect(response.body.error).toEqual({
            name: 'OpenProjectUnconfirmedError',
            statusCode: 502,
            code: 'unconfirmed',
            message: expect.stringContaining('it may have been made'),
          });
          expect(response.text).not.toContain('127.0.0.1');
          expect(written()).toHaveLength(1);

          // The list to look at does not come from the cache.
          fake.requests.length = 0;
          await listAll();
          expect(fake.requests).not.toEqual([]);
        },
      );
    });

    it('tells an agent the same', async () => {
      fake.noAnswer = sent => (isChange(sent) ? 'close' : undefined);

      await expect(
        invoke('create-work-package', {
          entityRef: 'component:default/api',
          subject: 'x',
        }),
      ).rejects.toThrow('Check the work packages before you send it again');
    });

    it('sends nothing when it cannot read what it needs first', async () => {
      fake.noAnswer = ({ url }) =>
        url.pathname.endsWith('/types') ? 'close' : undefined;

      const { status, body, text } = await send('post', 'api/work-packages', {
        subject: 'x',
      });

      expect(status).toBe(502);
      expect(body.error).toEqual({
        name: 'OpenProjectUnavailableError',
        statusCode: 502,
        code: 'unreadable',
        message: 'OpenProject could not be read',
      });
      expect(text).not.toContain('127.0.0.1');
      expect(written()).toEqual([]);
    });

    it('says that a refusal without a reason is one', async () => {
      override = sent => (isChange(sent) ? new FakeError(400, {}) : undefined);

      const { status, body } = await send('post', 'api/work-packages', {
        subject: 'x',
      });

      expect(status).toBe(502);
      expect(body.error.message).toBe('OpenProject refused the change');
    });
  });

  describe('who may write', () => {
    const calls: [string, JsonObject][] = [
      ['create-work-package', { subject: 'x' }],
      ['add-comment', { id: 92, comment: 'x' }],
      ['update-status', { id: 92, status: 'In progress' }],
    ];

    it.each(calls)(
      '%s: only plugins that the configuration names',
      async (name, input) => {
        const full = { entityRef: 'component:default/api', ...input };

        await expect(
          invoke(name, full, mockCredentials.service('plugin:search')),
        ).rejects.toThrow(
          "'search' is not in openproject.write.allowedPlugins",
        );
        await expect(
          invoke(name, full, mockCredentials.none()),
        ).rejects.toThrow('Sign in');
        expect(written()).toEqual([]);

        await invoke(name, full, temporal);
        expect(written()).toHaveLength(1);
      },
    );

    it.each(calls)(
      '%s: nobody who cannot read the entity',
      async (name, input) => {
        await expect(
          invoke(
            name,
            { entityRef: 'component:default/api', ...input },
            outsider,
          ),
        ).rejects.toThrow('Entity not found');
        expect(written()).toEqual([]);
      },
    );
  });

  describe('reading actions', () => {
    it('gets a work package as plain text', async () => {
      const output = await invoke('get-work-package', { id: 92 });

      expect(output).toMatchObject({
        id: 92,
        entityRef: 'component:default/api',
        status: { name: 'New', isClosed: false },
      });
      expect(output.description).toMatch(/^First & last\nx+…$/);
      expect(output.description).toHaveLength(4000);
      expect(output.children).toHaveLength(20);
      const comments = output.recentComments as { text: string }[];
      expect(comments.map(({ text }) => text.slice(0, 9))).toEqual(
        // The last one is internal.
        [5, 4, 3, 2, 1].map(index => `Comment ${index}`),
      );
      expect(comments[0].text).toHaveLength(1000);
      expect(output).not.toHaveProperty('descriptionHtml');
    });

    it.each([
      ['the caller cannot read any entity of it', 92, outsider],
      ['no entity names its project', 94, user],
      ['there is none', 999, user],
    ])('does not find a work package when %s', async (_name, id, caller) => {
      await expect(invoke('get-work-package', { id }, caller)).rejects.toThrow(
        `Work package #${id} not found`,
      );
    });

    const lastList = () =>
      fake.requests
        .filter(({ url }) => url.pathname.endsWith('/work_packages'))
        .at(-1)!.url.searchParams;

    it('lists the open ones of an entity', async () => {
      const output = await invoke('list-work-packages', {
        entityRef: 'component:default/suite',
        limit: 500,
      });

      expect(output).toMatchObject({ total: 1, scope: 'project' });
      expect(lastList().get('pageSize')).toBe('50');
      expect(JSON.parse(lastList().get('filters')!)).toEqual([
        { project: { operator: '=', values: ['38'] } },
        { status: { operator: '=', values: ['1', '7'] } },
      ]);
    });

    it('includes the subprojects when asked', async () => {
      const output = await invoke('list-work-packages', {
        entityRef: 'component:default/suite',
        status: 'all',
        includeSubprojects: true,
      });

      expect(output.scope).toBe('subtree');
      expect(JSON.parse(lastList().get('filters')!)).toEqual([
        { project: { operator: '=', values: ['38', '37'] } },
      ]);
    });

    it('does not find an entity that the caller cannot read', async () => {
      await expect(
        invoke(
          'list-work-packages',
          { entityRef: 'component:default/api' },
          outsider,
        ),
      ).rejects.toThrow('Entity not found');
    });
  });
});
