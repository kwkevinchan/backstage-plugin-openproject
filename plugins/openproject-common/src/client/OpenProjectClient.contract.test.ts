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

import { OpenProjectClient } from './OpenProjectClient';
import { halLinkId } from './hal';

/**
 * Runs the client against the OpenProject test server with its example data:
 *
 *   yarn openproject:up
 *   OPENPROJECT_TEST_URL=http://localhost:8080 yarn test --runInBand contract
 */
const baseUrl = process.env.OPENPROJECT_TEST_URL;
const describeWithServer = baseUrl ? describe : describe.skip;

describeWithServer('OpenProjectClient with an OpenProject server', () => {
  let client: OpenProjectClient;

  beforeAll(() => {
    client = new OpenProjectClient({
      baseUrl: baseUrl!,
      token: 'local-development-bot-token',
    });
  });

  it('reads a project by its identifier and its parent', async () => {
    const project = await client.getProject('payment-api');
    const parent = await client.getProject('payments');

    expect(project).toMatchObject({
      identifier: 'payment-api',
      name: 'Payment API',
      active: true,
      public: false,
      description: { format: 'markdown', raw: 'Example project Payment API.' },
    });
    expect(halLinkId(project._links.parent as { href: string })).toBe(
      parent.id,
    );
  });

  it('lists the active projects that the bot can see', async () => {
    const { total, _embedded } = await client.listProjects({
      filters: [{ field: 'active', operator: '=', values: ['t'] }],
      pageSize: 100,
    });

    expect(total).toBe(7);
    expect(
      _embedded.elements.map(project => project.identifier).sort(),
    ).toEqual([
      'engineering',
      'internal-drafts',
      'internal-notes',
      'marketing',
      'payment-api',
      'payment-web',
      'payments',
    ]);
  });

  it.each([
    [false, 6],
    [true, 30],
  ])(
    'lists work packages with includeSubprojects=%s',
    async (includeSubprojects, total) => {
      const page = await client.listWorkPackages({
        workspace: 'payments',
        includeSubprojects,
        filters: [],
        pageSize: 5,
      });

      expect(page.total).toBe(total);
      expect(page._embedded.elements).toHaveLength(5);
    },
  );

  it('sorts and pages', async () => {
    const list = (offset: number) =>
      client.listWorkPackages({
        workspace: 'payment-api',
        includeSubprojects: false,
        filters: [],
        sortBy: [['id', 'asc']],
        offset,
        pageSize: 10,
      });
    const ids = [
      ...(await list(1))._embedded.elements,
      ...(await list(2))._embedded.elements,
    ].map(item => item.id);

    expect(ids).toHaveLength(16);
    expect(ids).toEqual([...new Set(ids)].sort((a, b) => a - b));
  });

  it('reads one work package', async () => {
    const page = await client.listWorkPackages({
      workspace: 'payment-web',
      includeSubprojects: false,
      filters: [{ field: 'subject', operator: '~', values: ['card errors'] }],
    });
    const workPackage = await client.getWorkPackage(
      page._embedded.elements[0].id,
    );

    expect(workPackage).toMatchObject({
      _type: 'WorkPackage',
      subject: 'Show card errors in the checkout',
      dueDate: '2026-01-15',
      spentTime: 'PT0S',
      _links: { assignee: { title: 'Dana Miller' } },
    });
  });

  it('reports what the bot cannot read', async () => {
    await expect(client.getProject('no-such-project')).rejects.toMatchObject({
      name: 'OpenProjectApiError',
      statusCode: 404,
    });
    await expect(
      new OpenProjectClient({
        baseUrl: baseUrl!,
        token: 'wrong',
      }).getProject('payments'),
    ).rejects.toMatchObject({ statusCode: 401 });
  });
});
