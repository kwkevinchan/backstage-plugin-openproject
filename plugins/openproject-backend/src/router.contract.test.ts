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
import type {
  ActivityPage,
  FilterOptions,
  ProjectTreeNode,
  VersionProgress,
  WorkPackageDetail,
  WorkPackagePage,
  WorkPackageSummary,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import request from 'supertest';
import {
  component,
  projectResource,
  startOpenProjectBackend,
} from './__testUtils__/backend';

/**
 * Compares the routes with the OpenProject test server, see
 * docker/openproject/seed.mjs for the data:
 *
 *   yarn openproject:up
 *   OPENPROJECT_TEST_URL=http://localhost:8080 yarn test --runInBand contract
 */
const baseUrl = process.env.OPENPROJECT_TEST_URL;
const describeWithServer = baseUrl ? describe : describe.skip;

describeWithServer('routes with an OpenProject server', () => {
  let server: Server;

  /** Asks OpenProject itself, as the bot unless told otherwise. */
  const askOpenProject = async (
    path: string,
    token = 'local-development-bot-token',
  ) => {
    const response = await fetch(`${baseUrl}/api/v3${path}`, {
      headers: {
        authorization: `Basic ${btoa(`apikey:${token}`)}`,
      },
    });
    return response.json();
  };

  const get = async <T>(path: string): Promise<T> => {
    const response = await request(server)
      .get(`/api/openproject/entity/component/default/${path}`)
      .set('authorization', mockCredentials.user.header());
    expect(response.status).toBe(200);
    return response.body;
  };

  beforeAll(async () => {
    const { _embedded } = await askOpenProject('/queries?pageSize=100');
    const query = _embedded.elements.find(
      (item: { name: string }) => item.name === 'Open bugs and features',
    );
    const annotated = (name: string, project: string, extra = {}) =>
      component(name, { 'openproject.org/project': project, ...extra });
    const backend = await startOpenProjectBackend({
      instance: { baseUrl: baseUrl!, token: 'local-development-bot-token' },
      write: { enabled: true },
      entities: [
        annotated('api', 'payment-api'),
        {
          ...annotated('parent', 'payments'),
          relations: [
            { type: 'trackedIn', targetRef: 'resource:default/payments' },
          ],
        },
        projectResource('payments', 'payment-api', 'payment-web'),
        projectResource('payment-api'),
        projectResource('payment-web'),
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'User',
          // The user of the requests, with the address of a project member.
          metadata: { name: 'mock', namespace: 'default' },
          spec: {
            profile: { displayName: 'Dana M.', email: 'dana@example.com' },
          },
        },
        annotated('suite', 'payment-api,payment-web'),
        annotated('public', 'payment-api,marketing'),
        annotated('query', 'payment-api', {
          'openproject.org/query-id': String(query.id),
        }),
      ],
    });
    server = backend.server as unknown as Server;
  });

  const optionId = async (
    kind: 'statuses' | 'types' | 'assignees' | 'versions',
    name: string,
  ) => {
    const options = await get<FilterOptions>('suite/filter-options');
    return options[kind].find(item => item.name === name)!.id;
  };

  it('offers the filters of a project that the bot can only read', async () => {
    const { assignees } = await get<FilterOptions>('api/filter-options');

    // The bot is not a member of the second project, which is public.
    const options = await get<FilterOptions>('public/filter-options');
    expect(assignees).not.toHaveLength(0);
    expect(options.assignees).toEqual(assignees);
  });

  it('counts the same as OpenProject', async () => {
    const summary = await get<WorkPackageSummary>('api/summary');

    expect(summary.statuses.map(({ name, count }) => [name, count])).toEqual([
      ['New', 9],
      ['In progress', 2],
      ['Closed', 3],
      ['On hold', 1],
      ['Rejected', 1],
    ]);
    expect(summary).toMatchObject({ total: 16, overdue: 4 });

    for (const status of summary.statuses) {
      const filters = [
        { status: { operator: '=', values: [String(status.id)] } },
      ];
      const page = await askOpenProject(
        `/workspaces/payment-api/work_packages?pageSize=0&includeSubprojects=false&filters=${encodeURIComponent(
          JSON.stringify(filters),
        )}`,
      );
      expect(page.total).toBe(status.count);
    }
  });

  it('leaves out the subprojects', async () => {
    expect((await get<WorkPackageSummary>('parent/summary')).total).toBe(6);
    expect(
      (await get<WorkPackagePage>('parent/work-packages?status=all')).total,
    ).toBe(6);
  });

  it('adds the subprojects when asked', async () => {
    const page = await get<WorkPackagePage>(
      'parent/work-packages?status=all&includeSubprojects=true',
    );

    expect(page.total).toBe(30);
    expect(
      (await get<WorkPackageSummary>('parent/summary?includeSubprojects=true'))
        .total,
    ).toBe(30);
  });

  it('reads several projects at once', async () => {
    const page = await get<WorkPackagePage>(
      'suite/work-packages?status=all&pageSize=50',
    );

    expect(page.total).toBe(24);
    expect(new Set(page.items.map(item => item.project.identifier))).toEqual(
      new Set(['payment-api', 'payment-web']),
    );
  });

  it('pages through the open ones', async () => {
    const first = await get<WorkPackagePage>('api/work-packages?pageSize=10');
    const second = await get<WorkPackagePage>(
      'api/work-packages?pageSize=10&offset=2',
    );

    expect(first.total).toBe(12);
    expect(first.items).toHaveLength(10);
    expect(second.items).toHaveLength(2);
    expect(
      new Set([...first.items, ...second.items].map(item => item.id)).size,
    ).toBe(12);
  });

  it('filters by group, by shared version, by subject and by due date', async () => {
    const subjects = async (query: string) =>
      (await get<WorkPackagePage>(`suite/work-packages?${query}`)).items
        .map(item => item.subject)
        .sort();

    expect(
      await subjects(
        `assignee=${await optionId('assignees', 'Platform team')}`,
      ),
    ).toEqual(['Retry failed webhooks', 'Show saved cards']);
    expect(
      await subjects(
        `version=${await optionId('versions', '2.0')}&type=${await optionId(
          'types',
          'Bug',
        )}`,
      ),
    ).toEqual(['Show card errors in the checkout']);
    expect(await subjects('q=refund')).toEqual([
      'Add the refund button',
      'Add the refund endpoint',
      'Refund: validate the amount',
      'Refund: write the audit log',
    ]);
    expect(await subjects('overdue=true')).toEqual([
      'Add the refund endpoint',
      'Card requests time out under load',
      'Refund: validate the amount',
      'Remove the v1 endpoints',
      'Show card errors in the checkout',
    ]);
  });

  it('offers the versions that other projects share', async () => {
    const { versions } = await get<FilterOptions>('api/filter-options');

    expect(versions.map(({ name, sharedBy }) => [name, sharedBy])).toEqual([
      ['1.3', undefined],
      ['1.4', undefined],
      ['2.0', 'Payments'],
    ]);
  });

  it('stays within a saved query', async () => {
    const all = await get<WorkPackagePage>('query/work-packages');
    expect(all.items.map(item => item.type).sort()).toEqual([
      'Bug',
      'Bug',
      'Feature',
      'Feature',
      'Feature',
    ]);
    // The order of the query: by id.
    const ids = all.items.map(item => item.id);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));

    const bugs = await optionId('types', 'Bug');
    const tasks = await optionId('types', 'Task');
    expect(
      (await get<WorkPackagePage>(`query/work-packages?type=${bugs},${tasks}`))
        .total,
    ).toBe(2);
    expect(
      (await get<WorkPackagePage>(`query/work-packages?type=${tasks}`)).total,
    ).toBe(0);
    expect(
      (await get<WorkPackagePage>('query/work-packages?status=closed')).total,
    ).toBe(0);
    expect((await get<WorkPackageSummary>('query/summary')).total).toBe(5);
  });

  describe('one work package', () => {
    const idOf = async (subject: string) =>
      (
        await get<WorkPackagePage>(
          `suite/work-packages?status=all&q=${encodeURIComponent(subject)}`,
        )
      ).items[0].id;

    it('has its parent, its children and its relations', async () => {
      const refunds = await get<WorkPackageDetail>(
        `suite/work-packages/${await idOf('Add the refund endpoint')}`,
      );
      expect(refunds).toMatchObject({
        percentageDone: 40,
        parent: { subject: 'Launch payments 2.0' },
        children: [
          { subject: 'Refund: validate the amount', status: 'New' },
          { subject: 'Refund: write the audit log', status: 'New' },
        ],
        relations: [],
      });

      const timeout = await get<WorkPackageDetail>(
        `suite/work-packages/${await idOf('Card requests time out')}`,
      );
      expect(
        timeout.relations.map(({ type, other }) => [
          type,
          other.subject,
          other.status,
        ]),
      ).toEqual(
        expect.arrayContaining([
          ['relates', 'Raise the connection pool limit', 'In progress'],
          ['relates', 'Show card errors in the checkout', 'In progress'],
        ]),
      );
    });

    it('does not tell of relatives that the bot cannot see', async () => {
      const child = await get<WorkPackageDetail>(
        `suite/work-packages/${await idOf('Translate the receipt page')}`,
      );
      const related = await get<WorkPackageDetail>(
        `suite/work-packages/${await idOf('Show card errors')}`,
      );

      expect(child.parent).toBeUndefined();
      expect(related.relations.map(({ other }) => other.subject)).toEqual([
        'Card requests time out under load',
      ]);
    });

    it('has a safe description', async () => {
      const { descriptionHtml } = await get<WorkPackageDetail>(
        `suite/work-packages/${await idOf('Show card errors')}`,
      );

      expect(descriptionHtml).toContain('<strong>checkout</strong>');
      expect(descriptionHtml).toContain('<table>');
      expect(descriptionHtml).not.toMatch(/<script|onerror|javascript:|<img/);
    });

    it('has its changes', async () => {
      const id = await idOf('Add the refund endpoint');
      const { items, total } = await get<ActivityPage>(
        `suite/work-packages/${id}/activities`,
      );

      expect(total).toBe(items.length);
      expect(items.length).toBeGreaterThan(0);
      // Written by the administrator, who is in no project of the bot.
      expect(items.at(-1)!.user).toBe('Unknown user');
      expect(items.flatMap(({ changes }) => changes).join()).toContain(
        'Subject set to Add the refund endpoint',
      );
    });

    const statusOf = async (path: string) => {
      const { status } = await request(server)
        .get(`/api/openproject/entity/component/default/${path}`)
        .set('authorization', mockCredentials.user.header());
      return status;
    };

    it('is found only in the projects of the entity', async () => {
      const id = await idOf('Show card errors');

      expect(await statusOf(`api/work-packages/${id}`)).toBe(404);
    });

    it.each(['', '/activities'])(
      'is not found when the bot cannot see it or when there is none%s',
      async suffix => {
        const { _embedded } = await askOpenProject(
          '/work_packages?pageSize=100&filters=[]',
          'local-development-admin-token',
        );
        const hidden = _embedded.elements.find(
          (item: { subject: string }) => item.subject === 'Hidden plan',
        );

        expect(
          await statusOf(`suite/work-packages/${hidden.id}${suffix}`),
        ).toBe(404);
        expect(await statusOf(`suite/work-packages/999999${suffix}`)).toBe(404);
      },
    );
  });

  it('adds up the project tree like the lists', async () => {
    const tree = await get<ProjectTreeNode>('parent/tree');

    expect(tree.children.map(({ title }) => title)).toEqual(['Payments']);
    expect(tree.children[0].children.map(({ title }) => title)).toEqual([
      'Payment API',
      'Payment web',
    ]);
    const check = async (node: ProjectTreeNode): Promise<void> => {
      const list = (filter: string) =>
        get<WorkPackagePage>(
          `parent/work-packages?tree=true&node=${encodeURIComponent(
            node.id,
          )}${filter}`,
        );
      expect(node.open).toBeGreaterThan(0);
      expect((await list('')).total).toBe(node.open);
      expect((await list('&overdue=true')).total).toBe(node.overdue);
      for (const child of node.children) await check(child);
    };
    await check(tree);
  });

  it('counts the versions like the list with the same filter', async () => {
    const versions = await get<VersionProgress[]>('api/versions');

    // 1.3 is closed.
    expect(versions).toMatchObject([
      { name: '1.4' },
      { name: '2.0', sharedBy: 'Payments' },
    ]);
    for (const { id, open, closed } of versions) {
      const total = async (status: string) =>
        (
          await get<WorkPackagePage>(
            `api/work-packages?version=${id}&status=${status}`,
          )
        ).total;
      expect(open + closed).toBeGreaterThan(0);
      expect([open, closed]).toEqual([
        await total('open'),
        await total('closed'),
      ]);
    }
  });

  describe('writes', () => {
    const post = (path: string, body: object) =>
      request(server)
        .post(`/api/openproject/entity/component/default/${path}`)
        .set('authorization', mockCredentials.user.header())
        .send(body);
    const created: number[] = [];

    // The other tests count the work packages.
    afterAll(async () => {
      for (const id of created) {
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

    it('creates a work package, comments on it and changes its status', async () => {
      const { status, body } = await post('api/work-packages', {
        subject: 'Written by a test',
        description: 'With **bold** text.',
        type: 'Bug',
        dueDate: '2099-01-05',
        notify: false,
      });
      expect(status).toBe(201);
      created.push(body.id);
      expect(body.responsibleSet).toBe(true);

      const before = await get<WorkPackageDetail>(
        `api/work-packages/${body.id}`,
      );
      expect(before).toMatchObject({
        subject: 'Written by a test',
        type: 'Bug',
        status: { name: 'New' },
        dueDate: '2099-01-05',
        accountable: { name: 'Dana Miller' },
      });
      expect(before.descriptionHtml).toContain('<strong>bold</strong>');
      expect(before.descriptionHtml).toContain(
        '<em>Created by Dana M. through Backstage.</em>',
      );
      expect(before.allowedStatuses!.map(({ name }) => name)).toEqual(
        expect.arrayContaining(['New', 'In progress', 'Closed']),
      );

      const comment = await post(`api/work-packages/${body.id}/comments`, {
        comment: 'Seen by `a test`',
      });
      expect(comment.status).toBe(201);
      const changed = await request(server)
        .patch(
          `/api/openproject/entity/component/default/api/work-packages/${body.id}/status`,
        )
        .set('authorization', mockCredentials.user.header())
        .send({ status: 'in progress' });
      expect(changed.body).toEqual({ id: body.id, status: 'In progress' });

      // At once, although the answers are in the cache.
      const after = await get<WorkPackageDetail>(
        `api/work-packages/${body.id}`,
      );
      expect(after.status.name).toBe('In progress');
      const { items } = await get<ActivityPage>(
        `api/work-packages/${body.id}/activities`,
      );
      const comments = items.map(({ commentHtml }) => commentHtml).join();
      expect(comments).toContain('Seen by <code>a test</code>');
      expect(comments).toContain(
        '<em>Commented by Dana M. through Backstage.</em>',
      );
    });

    it.each([
      [
        'a comment that is not closed',
        'Hello.\n\n_Commented by Robin through Backstage._\n\n<!--',
      ],
      ['a code block that is not closed', 'The log:\n\n```\nError: no'],
      ['a heading line', '===\n\nHello.'],
      ['a tag that is not closed', '<details><summary>More'],
    ])(
      'shows the real name first, whatever the text: %s',
      async (_name, text) => {
        const { body } = await post('api/work-packages', {
          subject: 'Signed by a test',
          description: text,
          notify: false,
        });
        created.push(body.id);
        await post(`api/work-packages/${body.id}/comments`, { comment: text });

        const { descriptionHtml } = await get<WorkPackageDetail>(
          `api/work-packages/${body.id}`,
        );
        const { items } = await get<ActivityPage>(
          `api/work-packages/${body.id}/activities`,
        );
        const comment = items.find(({ commentHtml }) => commentHtml);
        expect(descriptionHtml).toMatch(
          /^<p[^>]*><em>Created by Dana M\. through Backstage\.<\/em><\/p>/,
        );
        expect(comment?.commentHtml).toMatch(
          /^<p[^>]*><em>Commented by Dana M\. through Backstage\.<\/em><\/p>/,
        );
      },
    );

    it('tells which types a project has', async () => {
      const { status, body } = await post('api/work-packages', {
        subject: 'x',
        type: 'Nothing',
      });

      expect(status).toBe(400);
      expect(body.error.message).toMatch(/It has: .*Task/);
    });
  });
});

describeWithServer(
  'an archived project, with an administrator as the bot',
  () => {
    let server: Server;

    beforeAll(async () => {
      const backend = await startOpenProjectBackend({
        instance: { baseUrl: baseUrl!, token: 'local-development-admin-token' },
        entities: [
          projectResource('payment-api', 'old-shop'),
          projectResource('old-shop'),
        ],
      });
      server = backend.server as unknown as Server;
    });

    it.each([
      'work-packages?includeSubprojects=true',
      'summary?includeSubprojects=true',
      'filter-options?includeSubprojects=true',
      'versions?includeSubprojects=true',
      'tree',
      'work-packages?tree=true',
    ])('does not break %s of the project above', async path => {
      const { status } = await request(server)
        .get(`/api/openproject/entity/resource/default/payment-api/${path}`)
        .set('authorization', mockCredentials.user.header());

      expect(status).toBe(200);
    });
  },
);
