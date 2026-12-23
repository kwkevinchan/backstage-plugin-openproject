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
import type { Entity } from '@backstage/catalog-model';
import request from 'supertest';
import type { ProjectTreeNode } from '@kwkevinchan/backstage-plugin-openproject-common';
import {
  component,
  outsider,
  projectResource,
  startOpenProjectBackend,
} from './__testUtils__/backend';
import { collection, FakeOpenProject } from './__testUtils__/FakeOpenProject';

const PROJECTS = [
  { id: 36, identifier: 'payments', open: 4, late: 1 },
  { id: 37, identifier: 'api', open: 12, late: 0 },
  { id: 38, identifier: 'web', open: 6, late: 2 },
  { id: 39, identifier: 'other', open: 5, late: 5 },
].map(project => ({
  _type: 'Project',
  active: true,
  name: project.identifier.toUpperCase(),
  _links: {},
  ...project,
}));

const relate = (entity: Entity, ...relations: string[]): Entity => ({
  ...entity,
  relations: [
    ...(entity.relations ?? []),
    ...relations.map(relation => {
      const [type, targetRef] = relation.split(' ');
      return { type, targetRef };
    }),
  ],
});
const annotated = (name: string, project: string) =>
  component(name, { 'openproject.org/project': project });

const group: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Group',
  metadata: { name: 'team', namespace: 'default', title: 'The team' },
  spec: { type: 'team', children: [] },
};

const ENTITIES = [
  relate(
    group,
    'ownerOf component:default/shop',
    'ownerOf resource:default/payments',
    'ownerOf component:default/hidden',
    'ownerOf component:default/archive',
  ),
  relate(
    annotated('shop', 'api'),
    'trackedIn resource:default/api',
    'dependsOn component:default/bank',
  ),
  relate(annotated('bank', 'web'), 'dependsOn component:default/shop'),
  annotated('archive', 'gone'),
  component('unlinked'),
  projectResource('payments', 'api', 'web'),
  projectResource('api'),
  projectResource('web'),
  projectResource('other'),
];

/** The tree as lines with the open and overdue numbers. */
const draw = (node: ProjectTreeNode, indent = ''): string[] => [
  `${indent}${node.title} ${node.open}/${node.overdue}${
    node.numbersOnly ? ' numbers only' : ''
  }`,
  ...node.children.flatMap(child => draw(child, `${indent}  `)),
];

describe('the project tree', () => {
  const fake = new FakeOpenProject(({ method, url, body }) => {
    const path = url.pathname.slice('/api/v3'.length);
    const single = PROJECTS.find(
      ({ identifier }) => path === `/workspaces/${identifier}`,
    );
    if (single) return single;
    if (path === '/projects') return collection(PROJECTS);
    if (path === '/statuses') {
      return collection([{ id: 1, name: 'New', isClosed: false }]);
    }
    if (method === 'POST' && path.endsWith('/activities')) return { id: 501 };
    if (method === 'POST' && path.endsWith('/form')) {
      return { _embedded: { schema: {} } };
    }
    if (method === 'POST') return { id: 120, _links: body._links };
    const one = /^\/work_packages\/(\d+)$/.exec(path);
    if (one) {
      // Work package 1036 is in project 36, and so on.
      const project = PROJECTS.find(({ id }) => id === Number(one[1]) - 1000);
      return (
        project && {
          _type: 'WorkPackage',
          id: Number(one[1]),
          subject: 'x',
          _embedded: { project },
          _links: {
            project: { href: `/api/v3/projects/${project.id}` },
            type: { href: '/api/v3/types/1', title: 'Task' },
            status: { href: '/api/v3/statuses/1', title: 'New' },
          },
        }
      );
    }
    if (path.endsWith('/types')) return collection([{ id: 1, name: 'Task' }]);
    if (/(relations|versions|available_assignees|principals)$/.test(path)) {
      return collection([]);
    }
    if (path !== '/work_packages') return undefined;

    const filters: Record<string, { values?: string[] }>[] = JSON.parse(
      url.searchParams.get('filters')!,
    );
    const asked = filters.find(({ project }) => project)?.project.values ?? [];
    const isLate = filters.some(({ dueDate }) => dueDate);
    if (url.searchParams.get('groupBy') !== 'project') return collection([]);
    return collection([], {
      groups: PROJECTS.filter(({ id }) => asked.includes(String(id))).map(
        ({ id, name, open, late }) => ({
          value: name,
          count: isLate ? late : open,
          _links: { valueLink: [{ href: `/api/v3/projects/${id}` }] },
        }),
      ),
    });
  });
  let baseUrl: string;
  let server: Server;
  let stop: () => Promise<void>;

  const start = async (tree: object = {}) => {
    const backend = await startOpenProjectBackend({
      instance: { baseUrl, token: 'x' },
      entities: ENTITIES,
      write: { enabled: true },
      tree: {
        showOn: [{ kind: 'group' }],
        relations: ['ownerOf', 'dependsOn'],
        ...tree,
      },
    });
    stop = () => backend.stop();
    server = backend.server as unknown as Server;
  };

  beforeAll(async () => {
    baseUrl = await fake.start();
  });
  afterAll(() => fake.stop());
  beforeEach(() => {
    fake.requests.length = 0;
  });
  afterEach(() => stop());

  const TEAM = 'group/default/team';
  const SHOP = 'component/default/shop';
  const get = (path: string, principal = mockCredentials.user()) =>
    request(server)
      .get(`/api/openproject/entity/${path}`)
      .set(
        'authorization',
        mockCredentials.user.header(principal.principal.userEntityRef),
      );
  /** The projects that the last list asked for. */
  const askedProjects = () => {
    const { url } = fake.requests
      .filter(item => item.url.pathname.endsWith('/work_packages'))
      .at(-1)!;
    const filters: Record<string, { values: string[] }>[] = JSON.parse(
      url.searchParams.get('filters')!,
    );
    return filters.find(({ project }) => project)!.project.values.sort();
  };

  it('adds up the numbers to the top', async () => {
    await start();

    const { status, body } = await get(`${TEAM}/tree`);

    expect(status).toBe(200);
    expect(draw(body)).toEqual([
      'The team 22/3',
      // Not there: hidden, which the user cannot read, and archive, whose
      // project the bot cannot see.
      '  shop 18/2',
      '    API 12/0',
      '    bank 6/2',
      '      WEB 6/2',
      '  PAYMENTS 4/1',
    ]);
    expect(body.children[0].children[0]).toMatchObject({
      id: 'project:api',
      entityRef: 'resource:default/api',
      project: { id: 37, identifier: 'api', url: `${baseUrl}/projects/api` },
    });
    // The projects, and the open and the late ones in one request each.
    expect(fake.requests).toHaveLength(3);
    await get(`${TEAM}/tree`);
    expect(fake.requests).toHaveLength(3);
  });

  it('lists the work packages of a node and everything below', async () => {
    await start();
    const list = async (query: string) => {
      const { status } = await get(`${TEAM}/work-packages?tree=true${query}`);
      expect(status).toBe(200);
      return askedProjects();
    };

    expect(await list('')).toEqual(['36', '37', '38']);
    expect(await list('&node=component:default/shop')).toEqual(['37', '38']);
    expect(await list('&node=project:web')).toEqual(['38']);
    for (const path of ['summary', 'filter-options', 'versions']) {
      const node = '?tree=true&node=component:default/bank';
      expect((await get(`${TEAM}/${path}${node}`)).status).toBe(200);
    }
  });

  it('finds nothing outside of the tree', async () => {
    await start();
    const statusOf = async (path: string) => (await get(path)).status;

    expect(await statusOf(`${TEAM}/work-packages?tree=true&node=x`)).toBe(404);
    expect(
      await statusOf(`${TEAM}/work-packages?tree=true&project=other`),
    ).toBe(404);
    expect(await statusOf(`${TEAM}/work-packages/1038?tree=true`)).toBe(200);
    expect(await statusOf(`${TEAM}/work-packages/1039?tree=true`)).toBe(404);
    // Without the parameter it is only the entity and its subprojects.
    expect(await statusOf(`${SHOP}/work-packages/1037`)).toBe(200);
    expect(await statusOf(`${SHOP}/work-packages/1038`)).toBe(404);
  });

  it('is there for entities with the annotation and the kinds in showOn', async () => {
    await start({ showOn: [] });

    expect((await get(`${TEAM}/tree`)).status).toBe(404);
    expect((await get('component/default/unlinked/tree')).status).toBe(404);
    expect(draw((await get(`${SHOP}/tree`)).body)).toEqual([
      'shop 18/2',
      '  API 12/0',
      '  bank 6/2',
      '    WEB 6/2',
    ]);
    expect((await get(`${SHOP}/tree`, outsider)).status).toBe(404);
  });

  it('gives only the numbers of a node with too many projects', async () => {
    await start({ maxProjectsPerQuery: 2 });

    expect(draw((await get(`${TEAM}/tree`)).body)).toEqual([
      'The team 22/3 numbers only',
      '  shop 18/2',
      '    API 12/0',
      '    bank 6/2',
      '      WEB 6/2',
      '  PAYMENTS 4/1',
    ]);
    // Two batches of two requests, and the projects.
    expect(fake.requests).toHaveLength(5);

    const { status, body } = await get(`${TEAM}/work-packages?tree=true`);
    expect(status).toBe(400);
    expect(body.error.message).toContain('more than 2 projects');
    expect(
      (await get(`${TEAM}/work-packages?tree=true&node=component:default/shop`))
        .status,
    ).toBe(200);
  });

  it('takes changes for the whole tree and nothing else', async () => {
    await start();
    const post = async (path: string, body: object) => {
      const response = await request(server)
        .post(`/api/openproject/entity/${path}`)
        .set('authorization', mockCredentials.user.header())
        .send(body);
      return `${response.status} ${response.body.error?.message ?? ''}`.trim();
    };
    const subject = 'x';

    expect(
      await post(`${TEAM}/work-packages`, { subject, project: 'web' }),
    ).toBe('201');
    expect(
      await post(`${TEAM}/work-packages`, { subject, project: 'other' }),
    ).toBe("404 Project 'other' not found");
    expect(await post(`${TEAM}/work-packages`, { subject })).toMatch(
      /^400 .*name one of api, web, gone, payments$/,
    );
    expect(
      await post(`${SHOP}/work-packages/1038/comments`, { comment: 'x' }),
    ).toBe('201');
    expect(
      await post(`${SHOP}/work-packages/1036/comments`, { comment: 'x' }),
    ).toMatch(/^404/);
  });
});
