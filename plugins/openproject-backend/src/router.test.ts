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
import { mockCredentials } from '@backstage/backend-test-utils';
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

const project = (id: number, identifier: string) => ({
  active: true,
  _type: 'Project',
  id,
  identifier,
  name: identifier.toUpperCase(),
  _links: {},
});

const workPackage = {
  _type: 'WorkPackage',
  id: 92,
  subject: 'Add the refund endpoint',
  dueDate: '2026-01-15',
  percentageDone: 40,
  spentTime: 'PT2H',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-02T00:00:00Z',
  _links: {
    project: { href: '/api/v3/projects/37', title: 'API' },
    type: { href: '/api/v3/types/4', title: 'Feature' },
    status: { href: '/api/v3/statuses/7', title: 'In progress' },
    priority: { href: '/api/v3/priorities/8', title: 'Normal' },
    assignee: { href: '/api/v3/groups/8', title: 'Platform team' },
    targetVersions: [{ href: '/api/v3/versions/17', title: '2.0' }],
    parent: { href: '/api/v3/work_packages/86', title: 'Launch' },
  },
};

/** Work package 92 as it is read alone, with an unsafe description. */
const singleWorkPackage = {
  ...workPackage,
  description: {
    format: 'markdown',
    raw: '…',
    html: '<p>See <a href="/projects/api">the project</a></p><script>x()</script>',
  },
  _embedded: { project: project(37, 'api') },
  _links: {
    ...workPackage._links,
    responsible: { href: '/api/v3/users/6', title: 'Dana Miller' },
  },
};

const link = (id: number, title: string) => ({
  href: `/api/v3/work_packages/${id}`,
  title,
});

const relations = [
  {
    type: 'blocks',
    reverseType: 'blocked',
    _links: { from: link(92, 'Add the refund endpoint'), to: link(95, 'Pay') },
  },
  {
    type: 'follows',
    reverseType: 'precedes',
    _links: { from: link(96, 'Release'), to: link(92, 'Add the refund') },
  },
];

const activity = (id: number, extra: object = {}) => ({
  id,
  internal: false,
  comment: { format: 'markdown', raw: '', html: '' },
  details: [{ format: 'custom', raw: `Change ${id}`, html: '' }],
  createdAt: '2026-12-01T00:00:00Z',
  _links: { user: { href: '/api/v3/users/6' } },
  ...extra,
});

const comment = (raw: string) => ({
  comment: { format: 'markdown', raw, html: `<p onclick="x()">${raw}</p>` },
  details: [],
});

const activities = [
  ...Array.from({ length: 20 }, (_, index) => activity(index + 1)),
  activity(21, {
    details: [
      { format: 'custom', raw: 'Description changed (/journals/9/diff/x)' },
    ],
  }),
  activity(22, { ...comment('Only for us'), internal: true }),
  activity(23, {
    ...comment('Looks good'),
    _links: { user: { href: '/api/v3/users/7' } },
  }),
  // A comment that was removed.
  activity(24, { details: [] }),
];

function answer({ url }: FakeRequest): object | undefined {
  switch (url.pathname.slice('/api/v3'.length)) {
    case '/workspaces/api':
      return project(37, 'api');
    case '/workspaces/public':
      return project(39, 'public');
    case '/workspaces/closed':
      return project(40, 'closed');
    case '/workspaces/archived':
      return { ...project(41, 'archived'), active: false };
    case '/workspaces/web':
      return project(38, 'web');
    case '/projects':
      return collection([project(37, 'api'), project(38, 'web')]);
    case '/statuses':
      return collection([
        { id: 1, name: 'New', isClosed: false, color: '#1098AD' },
        { id: 7, name: 'In progress', isClosed: false, color: '#CC5DE8' },
        { id: 12, name: 'Closed', isClosed: true, color: null },
      ]);
    case '/workspaces/37/types':
    case '/workspaces/38/types':
    case '/workspaces/39/types':
      return collection([{ id: 4, name: 'Feature' }]);
    case '/workspaces/37/available_assignees':
      return collection([
        { _type: 'User', id: 6, name: 'Dana Miller' },
        { _type: 'Group', id: 8, name: 'Platform team' },
      ]);
    case '/workspaces/38/available_assignees':
      return collection([{ _type: 'User', id: 6, name: 'Dana Miller' }]);
    case '/workspaces/37/versions':
      return collection([
        {
          id: 17,
          name: '2.0',
          status: 'open',
          _links: {
            definingProject: {
              href: '/api/v3/projects/36',
              title: 'Payments',
            },
          },
        },
        {
          id: 18,
          name: '1.4',
          status: 'locked',
          _links: { definingProject: { href: '/api/v3/projects/37' } },
        },
        {
          id: 16,
          name: '1.3',
          status: 'closed',
          _links: { definingProject: { href: '/api/v3/projects/37' } },
        },
      ]);
    case '/workspaces/39/available_assignees':
    case '/workspaces/40/types':
    case '/workspaces/40/versions':
    case '/workspaces/40/available_assignees':
      return new FakeError(403, { _type: 'Error', message: 'secret' });
    case '/workspaces/38/versions':
    case '/workspaces/39/versions':
      return collection([]);
    case '/work_packages/92':
      return singleWorkPackage;
    case '/work_packages/92/activities':
      return collection(activities);
    case '/relations':
      return collection(relations);
    case '/users/6':
      return { _type: 'User', id: 6, name: 'Dana Miller' };
    case '/work_packages':
      if (url.searchParams.get('filters')?.includes('"parent"')) {
        return collection([
          {
            id: 93,
            subject: 'Validate the amount',
            _links: { status: { href: '/api/v3/statuses/1', title: 'New' } },
          },
        ]);
      }
      if (url.searchParams.get('filters')?.includes('"id"')) {
        return collection([
          {
            id: 95,
            subject: 'Pay',
            _links: { status: { href: '/api/v3/statuses/1', title: 'New' } },
          },
        ]);
      }
      if (url.searchParams.get('groupBy') === 'version') {
        const isClosed = url.searchParams.get('filters')!.includes('["12"]');
        return collection([], {
          groups: [
            {
              value: '2.0',
              count: isClosed ? 5 : 3,
              _links: { valueLink: [{ href: '/api/v3/versions/17' }] },
            },
            { value: null, count: 9, _links: { valueLink: [] } },
          ],
        });
      }
      if (url.searchParams.get('groupBy') === 'status') {
        const group = (id: number, count: number) => ({
          value: String(id),
          count,
          _links: { valueLink: [{ href: `/api/v3/statuses/${id}` }] },
        });
        return collection([], {
          total: 9,
          groups: [group(12, 3), group(1, 6)],
        });
      }
      if (url.searchParams.get('pageSize') === '0') {
        return collection([], { total: 2 });
      }
      return collection([workPackage], { total: 41 });
    default:
      return undefined;
  }
}

describe('routes', () => {
  const fake = new FakeOpenProject(answer);
  let baseUrl: string;
  let server: Server;

  const get = (path: string, credentials = mockCredentials.user()) =>
    request(server)
      .get(`/api/openproject/entity/component/default/${path}`)
      .set(
        'authorization',
        mockCredentials.user.header(credentials.principal.userEntityRef),
      );

  beforeAll(async () => {
    baseUrl = await fake.start();
  });
  afterAll(() => fake.stop());

  beforeEach(async () => {
    fake.requests.length = 0;
    fake.failWith = undefined;
    const annotated = (name: string, value: string, extra = {}) =>
      component(name, { 'openproject.org/project': value, ...extra });
    const backend = await startOpenProjectBackend({
      instance: { baseUrl, token: 'bot-token', pageSize: 50 },
      entities: [
        component('unlinked'),
        annotated('api', 'api'),
        annotated('both', 'api,web'),
        annotated('public', 'api,public'),
        annotated('without', 'api,closed'),
        annotated('closed', 'closed'),
        annotated('archived', 'archived'),
        {
          ...annotated('parent-of-archived', 'api'),
          relations: [
            { type: 'trackedIn', targetRef: 'resource:default/above-archived' },
          ],
        },
        projectResource('above-archived', 'archived'),
        projectResource('archived'),
        {
          ...annotated('parent-of-wrong', 'api'),
          relations: [
            { type: 'trackedIn', targetRef: 'resource:default/above-wrong' },
          ],
        },
        projectResource('above-wrong', '12'),
        projectResource('12'),
        annotated('web', 'web'),
        annotated('gone', 'gone'),
        {
          ...annotated('suite', 'web'),
          relations: [{ type: 'trackedIn', targetRef: 'resource:default/web' }],
        },
        projectResource('web', 'api'),
        projectResource('api'),
        // The catalog still has a subproject that is gone from OpenProject.
        {
          ...annotated('stale', 'api'),
          relations: [
            { type: 'trackedIn', targetRef: 'resource:default/parent' },
          ],
        },
        projectResource('parent', 'gone', 'web'),
        projectResource('gone'),
        annotated('elsewhere', 'api', { 'openproject.org/instance': 'other' }),
      ],
    });
    server = backend.server as unknown as Server;
  });

  const lastList = () =>
    fake.requests
      .filter(({ url }) => url.pathname.endsWith('/work_packages'))
      .at(-1)!.url.searchParams;

  it('sums up an entity', async () => {
    const { status, body } = await get('api/summary');

    expect(status).toBe(200);
    expect(body).toEqual({
      projects: [
        {
          id: 37,
          identifier: 'api',
          name: 'API',
          url: `${baseUrl}/projects/api`,
        },
      ],
      statuses: [
        { id: 1, name: 'New', isClosed: false, color: '#1098AD', count: 6 },
        { id: 12, name: 'Closed', isClosed: true, count: 3 },
      ],
      overdue: 2,
      total: 9,
    });
  });

  it('lists work packages as plain objects', async () => {
    const { status, body } = await get('api/work-packages');

    expect(status).toBe(200);
    expect(body).toEqual({
      items: [
        {
          id: 92,
          subject: 'Add the refund endpoint',
          project: { id: 37, identifier: 'api', name: 'API' },
          type: 'Feature',
          status: { name: 'In progress', isClosed: false, color: '#CC5DE8' },
          priority: 'Normal',
          assignee: { kind: 'group', id: 8, name: 'Platform team' },
          version: '2.0',
          parent: { id: 86, subject: 'Launch' },
          dueDate: '2026-01-15',
          percentageDone: 40,
          spentTime: 'PT2H',
          updatedAt: '2026-12-02T00:00:00Z',
          url: `${baseUrl}/work_packages/92`,
        },
      ],
      total: 41,
      offset: 1,
      pageSize: 20,
      projectUrl: `${baseUrl}/projects/api/work_packages`,
    });
    expect(lastList().get('includeSubprojects')).toBe('false');
    expect(lastList().get('sortBy')).toBe('[["updatedAt","desc"]]');
    // Open ones, when the caller names no status.
    expect(JSON.parse(lastList().get('filters')!)).toEqual([
      { project: { operator: '=', values: ['37'] } },
      { status: { operator: '=', values: ['1', '7'] } },
    ]);
  });

  it('reads all projects of an entity with one request', async () => {
    const { body } = await get('both/work-packages?status=all&pageSize=500');

    expect(body.projectUrl).toBe(`${baseUrl}/work_packages`);
    expect(body.pageSize).toBe(50);
    expect(JSON.parse(lastList().get('filters')!)).toEqual([
      { project: { operator: '=', values: ['37', '38'] } },
    ]);
  });

  it('limits an entity to one of its projects', async () => {
    await get('both/work-packages?status=all&project=api');
    expect(JSON.parse(lastList().get('filters')!)).toEqual([
      { project: { operator: '=', values: ['37'] } },
    ]);

    expect((await get('api/work-packages?project=web')).status).toBe(404);
  });

  it('extends an entity to its subprojects only when asked', async () => {
    const projects = () =>
      JSON.parse(lastList().get('filters')!)[0].project.values;

    await get('suite/work-packages?status=all');
    expect(projects()).toEqual(['38']);

    await get('suite/work-packages?status=all&includeSubprojects=true');
    expect(projects()).toEqual(['38', '37']);
    // Never left to the setting of the server.
    expect(lastList().get('includeSubprojects')).toBe('false');

    expect(
      (await get('suite/filter-options?includeSubprojects=true')).body
        .assignees,
    ).toHaveLength(2);
    expect((await get('suite/filter-options')).body.assignees).toHaveLength(1);
  });

  it('opens a work package of a subproject', async () => {
    expect((await get('suite/work-packages/92')).status).toBe(200);
  });

  it('leaves out a subproject that is gone from OpenProject', async () => {
    const statusOf = async (path: string) => (await get(path)).status;

    // The work package of the entity itself opens, and so does its activity.
    expect(await statusOf('stale/work-packages/92')).toBe(200);
    expect(await statusOf('stale/work-packages/92/activities')).toBe(200);
    for (const path of ['work-packages', 'summary', 'filter-options']) {
      expect(await statusOf(`stale/${path}?includeSubprojects=true`)).toBe(200);
    }
    expect(JSON.parse(lastList().get('filters')!)).toContainEqual({
      project: { operator: '=', values: ['37', '38'] },
    });

    // Only when it is not found. Any other answer is a problem to see.
    fake.failWith = 403;
    expect(await statusOf('stale/work-packages/92')).toBe(502);
  });

  it('collects the filter options of all projects', async () => {
    const { body } = await get('both/filter-options');

    expect(body).toEqual({
      statuses: [
        { id: 1, name: 'New', isClosed: false, color: '#1098AD' },
        { id: 7, name: 'In progress', isClosed: false, color: '#CC5DE8' },
        { id: 12, name: 'Closed', isClosed: true },
      ],
      types: [{ id: 4, name: 'Feature' }],
      assignees: [
        { kind: 'user', id: 6, name: 'Dana Miller' },
        { kind: 'group', id: 8, name: 'Platform team' },
      ],
      versions: [
        { id: 16, name: '1.3' },
        { id: 18, name: '1.4' },
        { id: 17, name: '2.0', sharedBy: 'Payments' },
      ],
    });
  });

  it('offers no assignees of a project that the bot can only read', async () => {
    const { status, body } = await get('public/filter-options');

    expect(status).toBe(200);
    expect(body.types).toEqual([{ id: 4, name: 'Feature' }]);
    // Those of the other project.
    expect(body.assignees).toHaveLength(2);
  });

  it('leaves a project without work packages out of the options', async () => {
    const { status, body } = await get('without/filter-options');

    expect(status).toBe(200);
    expect(body.types).toEqual([{ id: 4, name: 'Feature' }]);
    expect(body.versions).toHaveLength(3);
    expect((await get('without/versions')).body).toHaveLength(2);
    // With nothing else to show, the reason is worth more than an empty page.
    expect((await get('closed/filter-options')).status).toBe(502);
    expect((await get('closed/versions')).status).toBe(502);
  });

  it('leaves out an archived subproject, which an administrator can see', async () => {
    const { status } = await get(
      'parent-of-archived/work-packages?includeSubprojects=true',
    );

    expect(status).toBe(200);
    expect(JSON.parse(lastList().get('filters')!)[0].project.values).toEqual([
      '37',
    ]);
    expect((await get('archived/work-packages')).status).toBe(404);
  });

  it('leaves out a subproject with wrong annotations', async () => {
    const { status } = await get(
      'parent-of-wrong/work-packages?includeSubprojects=true',
    );

    expect(status).toBe(200);
    expect(JSON.parse(lastList().get('filters')!)[0].project.values).toEqual([
      '37',
    ]);
  });

  it('reads everything about one work package', async () => {
    const { status, body } = await get('api/work-packages/92');

    expect(status).toBe(200);
    expect(body).toMatchObject({
      id: 92,
      subject: 'Add the refund endpoint',
      spentTime: 'PT2H',
      accountable: { kind: 'user', id: 6, name: 'Dana Miller' },
      parent: { id: 86, subject: 'Launch' },
      children: [{ id: 93, subject: 'Validate the amount', status: 'New' }],
      relations: [
        { type: 'blocks', other: { id: 95, subject: 'Pay', status: 'New' } },
        { type: 'precedes', other: { id: 96, subject: 'Release' } },
      ],
    });
    expect(body.descriptionHtml).toBe(
      `<p>See <a href="${baseUrl}/projects/api" target="_blank" rel="noopener noreferrer">the project</a></p>`,
    );
  });

  it('reads the latest activities, newest first', async () => {
    const { body } = await get('api/work-packages/92/activities');

    // The internal comment and the removed one do not count.
    expect(body.total).toBe(22);
    expect(body.items).toHaveLength(20);
    expect(body.items.slice(0, 3)).toEqual([
      {
        id: 23,
        user: 'Unknown user',
        createdAt: '2026-12-01T00:00:00Z',
        commentHtml: '<p>Looks good</p>',
        changes: [],
      },
      {
        id: 21,
        user: 'Dana Miller',
        createdAt: '2026-12-01T00:00:00Z',
        changes: ['Description changed'],
      },
      {
        id: 20,
        user: 'Dana Miller',
        createdAt: '2026-12-01T00:00:00Z',
        changes: ['Change 20'],
      },
    ]);
    expect(
      fake.requests.filter(({ url }) => url.pathname.includes('/users/')),
    ).toHaveLength(2);
  });

  it.each(['web/work-packages/92', 'web/work-packages/92/activities'])(
    'hides a work package of another project: %s',
    async path => {
      // Also when the answer is in the cache.
      expect((await get(path.replace('web', 'api'))).status).toBe(200);

      const { status, body } = await get(path);

      expect(status).toBe(404);
      expect(body.error.message).toBe('Work package #92 not found');
    },
  );

  it('asks nothing more about a work package that is not there', async () => {
    const { status } = await get('api/work-packages/404');

    expect(status).toBe(404);
    // OpenProject refuses a filter with such an id, which is no 404.
    expect(fake.requests.map(({ url }) => url.pathname)).toEqual([
      '/api/v3/work_packages/404',
    ]);
  });

  it('limits the filter options to one project', async () => {
    const { body } = await get('both/filter-options?project=web');

    expect(body.assignees).toHaveLength(1);
    expect((await get('api/filter-options?project=web')).status).toBe(404);
  });

  it('tells how far the versions are, without the closed ones', async () => {
    const { body } = await get('api/versions');

    expect(body).toEqual([
      {
        id: 18,
        name: '1.4',
        open: 0,
        closed: 0,
        url: expect.stringMatching(/\/versions\/18$/),
      },
      {
        id: 17,
        name: '2.0',
        sharedBy: 'Payments',
        open: 3,
        closed: 5,
        url: expect.stringMatching(/\/versions\/17$/),
      },
    ]);
  });

  it('answers the same question from the cache', async () => {
    await get('api/work-packages?type=4,7');
    const before = fake.requests.length;

    await get('api/work-packages?type=7&type=4');
    expect(fake.requests).toHaveLength(before);

    await get('api/work-packages?type=7');
    expect(fake.requests).toHaveLength(before + 1);
  });

  it.each([
    'summary',
    'work-packages',
    'work-packages/92',
    'work-packages/92/activities',
    'filter-options',
  ])(
    'hides %s from a user who cannot read the entity, cached or not',
    async route => {
      expect((await get(`api/${route}`, outsider)).status).toBe(404);
      expect(fake.requests).toHaveLength(0);

      expect((await get(`api/${route}`)).status).toBe(200);
      expect((await get(`api/${route}`, outsider)).status).toBe(404);
    },
  );

  it.each([
    ['missing/summary', 404, 'Entity not found'],
    ['unlinked/summary', 404, 'not linked to OpenProject'],
    ['gone/summary', 404, "OpenProject project 'gone' not found"],
    ['elsewhere/summary', 400, "names 'other', which is not configured"],
    ['api/work-packages/404', 404, 'Work package #404 not found'],
    ['api/work-packages/x', 400, 'not the id of a work package'],
    ['api/work-packages?type=x', 400, 'Invalid parameter type'],
  ])('answers %s with %s', async (path, status, message) => {
    const response = await get(path);

    expect(response.status).toBe(status);
    expect(response.body.error.message).toContain(message);
  });

  it.each([401, 403, 500])('turns %s of OpenProject into 502', async status => {
    fake.failWith = status;

    const response = await get('api/summary');

    expect(response.status).toBe(502);
    expect(response.text).not.toContain('secret');
  });

  it('needs a signed-in user', async () => {
    const response = await request(server)
      .get('/api/openproject/entity/component/default/api/summary')
      .set('authorization', mockCredentials.none.header());

    expect(response.status).toBe(401);
  });
});
