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

import { mockServices } from '@backstage/backend-test-utils';
import type { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import type { IndexableDocument } from '@backstage/plugin-search-common';
import {
  type OpenProjectClient,
  type OpenProjectFilter,
  type OpenProjectWorkPackageListOptions,
  readOpenProjectConfig,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { WorkPackageCollatorFactory } from './WorkPackageCollatorFactory';

const resource = (
  name: string,
  change: { type?: string; instance?: string; namespace?: string } = {},
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name,
    namespace: change.namespace ?? 'default',
    annotations: {
      'openproject.org/project': name,
      ...(change.instance && { 'openproject.org/instance': change.instance }),
    },
  },
  spec: { type: change.type ?? 'openproject-project' },
});

const workPackage = (id: number, projectId: number, status = 'New') => ({
  _type: 'WorkPackage',
  id,
  subject: `Subject ${id}`,
  _links: {
    project: { href: `/api/v3/projects/${projectId}` },
    type: { href: '/api/v3/types/7', title: 'Bug' },
    status: { href: '/api/v3/statuses/1', title: status },
  },
});

const page = <T>(items: T[], { offset = 1, pageSize = 20 }) => {
  const elements = items.slice((offset - 1) * pageSize, offset * pageSize);
  return {
    total: items.length,
    count: elements.length,
    _embedded: { elements },
  };
};

const valueOf = (filters: OpenProjectFilter[], name: string) =>
  filters.find(({ field }) => field === name);

const collect = async (options: {
  entities: Entity[];
  /** Identifiers in OpenProject; the first has id 1. */
  projects: string[];
  open?: object[];
  closed?: object[];
  config?: object;
}) => {
  const { entities, projects, open = [], closed = [] } = options;
  const listWorkPackages = jest.fn(
    async (request: OpenProjectWorkPackageListOptions) =>
      page(
        valueOf(request.filters!, 'status')!.operator === 'o' ? open : closed,
        request,
      ),
  );
  const factory = new WorkPackageCollatorFactory({
    auth: mockServices.auth(),
    catalog: catalogServiceMock({ entities }),
    client: {
      listProjects: async (request: object) =>
        page(
          projects.map((identifier, index) => ({
            id: index + 1,
            identifier,
            name: identifier.toUpperCase(),
          })),
          request,
        ),
      listWorkPackages,
    } as unknown as OpenProjectClient,
    config: readOpenProjectConfig(
      new ConfigReader({
        openproject: {
          instances: [{ baseUrl: 'https://op.example.com', token: 'x' }],
          ...options.config,
        },
      }),
    ),
    logger: mockServices.logger.mock(),
  });
  const documents: IndexableDocument[] = [];
  for await (const item of await factory.getCollator()) documents.push(item);
  return {
    documents,
    requests: listWorkPackages.mock.calls.map(([request]) => request),
  };
};

describe('WorkPackageCollatorFactory', () => {
  it('describes a work package and who may find it', async () => {
    const { documents } = await collect({
      entities: [resource('api', { namespace: 'op' })],
      projects: ['api'],
      open: [workPackage(92, 1, 'In progress')],
    });

    expect(documents).toEqual([
      {
        title: '#92 Subject 92',
        text: 'OP#92 · Bug · In progress · API',
        location: '/catalog/op/resource/api/openproject?wp=92',
        authorization: { resourceRef: 'resource:op/api' },
      },
    ]);
  });

  it('asks only for the projects in the catalog', async () => {
    const { requests } = await collect({
      entities: [
        resource('api'),
        resource('web'),
        resource('database', { type: 'database' }),
        resource('other', { instance: 'second' }),
      ],
      projects: ['structure', 'api', 'other', 'web', 'database'],
    });

    for (const { filters } of requests) {
      expect(valueOf(filters!, 'project')!.values).toEqual(['2', '4']);
    }
  });

  it('goes on without an entity that has wrong annotations', async () => {
    const { requests } = await collect({
      // The number of a project, where its identifier belongs.
      entities: [resource('12'), resource('api')],
      projects: ['api'],
    });

    expect(valueOf(requests[0].filters!, 'project')!.values).toEqual(['1']);
  });

  it('asks for open ones and for those that changed lately', async () => {
    const run = (config?: object) =>
      collect({ entities: [resource('api')], projects: ['api'], config });
    const conditions = ({ requests }: Awaited<ReturnType<typeof run>>) =>
      requests.map(({ filters }) => [
        valueOf(filters!, 'status')!.operator,
        valueOf(filters!, 'updatedAt')?.values,
      ]);

    expect(conditions(await run())).toEqual([
      ['o', undefined],
      ['c', ['90']],
    ]);
    expect(conditions(await run({ search: { closedWithinDays: 7 } }))).toEqual([
      ['o', undefined],
      ['c', ['7']],
    ]);
  });

  it('reads all pages and splits many projects', async () => {
    const names = Array.from({ length: 60 }, (_, index) => `p${index}`);
    const { documents, requests } = await collect({
      entities: names.map(name => resource(name)),
      projects: names,
      open: Array.from({ length: 250 }, (_, index) => workPackage(index, 1)),
    });

    // Two groups of projects, each with two pages of open ones and one of
    // closed ones.
    expect(requests).toHaveLength(6);
    expect(valueOf(requests[0].filters!, 'project')!.values).toHaveLength(50);
    expect(valueOf(requests[5].filters!, 'project')!.values).toHaveLength(10);
    expect(documents).toHaveLength(500);
  });

  it('asks for nothing without projects in the catalog', async () => {
    const { documents, requests } = await collect({
      entities: [],
      projects: ['api'],
    });

    expect({ documents, requests }).toEqual({ documents: [], requests: [] });
  });
});
