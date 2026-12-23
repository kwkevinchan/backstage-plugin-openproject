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
import { schedulerServiceFactory } from '@backstage/backend-defaults/scheduler';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { createServiceFactory } from '@backstage/backend-plugin-api';
import type { Entity } from '@backstage/catalog-model';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { ConfigReader } from '@backstage/config';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import type { IndexableDocument } from '@backstage/plugin-search-common';
import searchPlugin from '@backstage/plugin-search-backend';
import {
  OpenProjectClient,
  readOpenProjectConfig,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import request from 'supertest';
import searchModuleOpenProject from '.';
import { WorkPackageCollatorFactory } from './WorkPackageCollatorFactory';

/**
 * Indexes the work packages of the OpenProject test server into a real
 * search backend, see docker/openproject/seed.mjs for the data:
 *
 *   yarn openproject:up
 *   OPENPROJECT_TEST_URL=http://localhost:8080 yarn test --runInBand contract
 */
const baseUrl = process.env.OPENPROJECT_TEST_URL;
const describeWithServer = baseUrl ? describe : describe.skip;

const project = (name: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name,
    namespace: 'default',
    annotations: { 'openproject.org/project': name },
  },
  spec: { type: 'openproject-project', owner: 'guests' },
});

describeWithServer('the search with an OpenProject server', () => {
  let server: Server;
  let stop: () => Promise<void>;
  let refused: string | undefined = 'resource:default/payment-web';
  // As with a policy that lets a user read some entities.
  const permissions = mockServices.permissions.mock({
    authorizeConditional: async queries =>
      queries.map(() => ({
        result: AuthorizeResult.CONDITIONAL,
        pluginId: 'catalog',
        resourceType: 'catalog-entity',
        conditions: { rule: 'IS_ENTITY_OWNER', resourceType: 'catalog-entity' },
      })),
    authorize: async queries =>
      queries.map(query => ({
        result:
          'resourceRef' in query && query.resourceRef === refused
            ? AuthorizeResult.DENY
            : AuthorizeResult.ALLOW,
      })),
  });

  const query = (term: string) =>
    request(server)
      .get(`/api/search/query?term=${encodeURIComponent(term)}`)
      .set('authorization', mockCredentials.user.header());

  beforeAll(async () => {
    const backend = await startTestBackend({
      features: [
        searchPlugin,
        searchModuleOpenProject,
        schedulerServiceFactory,
        permissions.factory,
        createServiceFactory({
          service: catalogServiceRef,
          deps: {},
          factory: () =>
            catalogServiceMock({
              entities: [
                project('payments'),
                project('payment-api'),
                project('payment-web'),
              ],
            }),
        }),
        mockServices.rootConfig.factory({
          data: {
            permission: { enabled: true },
            openproject: {
              instances: [{ baseUrl, token: 'local-development-bot-token' }],
            },
            search: {
              collators: {
                openproject: {
                  schedule: {
                    frequency: { hours: 1 },
                    timeout: { minutes: 1 },
                    initialDelay: { seconds: 0 },
                  },
                },
              },
            },
          },
        }),
      ],
    });
    stop = () => backend.stop();
    server = backend.server as unknown as Server;

    // There is no index before the first run has ended.
    const end = Date.now() + 30_000;
    while ((await query('x')).status !== 200 && Date.now() < end) {
      await new Promise(resolve => {
        setTimeout(resolve, 500);
      });
    }
  }, 60_000);
  afterAll(() => stop());

  const find = async (term: string) => {
    const { status, body } = await query(term);
    expect(status).toBe(200);
    return (body.results as { document: IndexableDocument }[]).map(
      ({ document }) => document,
    );
  };

  it('finds a work package by its number and by its subject', async () => {
    const [document] = await find('refund endpoint');

    const [id] = /\d+/.exec(document.title)!;
    expect(document).toMatchObject({
      title: `#${id} Add the refund endpoint`,
      text: `OP#${id} · Feature · In progress · Payment API`,
      location: `/catalog/default/resource/payment-api/openproject?wp=${id}`,
    });
    expect((await find(`OP#${id}`))[0]).toEqual(document);
  });

  it('hides the work packages of a project that the user cannot read', async () => {
    const titles = async (term: string) =>
      (await find(term)).map(({ title }) => title.replace(/^#\d+ /, ''));

    expect(await titles('launch payments')).toContain('Launch payments 2.0');
    expect(await titles('checkout')).not.toContain(
      'Show card errors in the checkout',
    );
    // It is there, for those who can read the project.
    refused = undefined;
    expect(await titles('checkout')).toContain(
      'Show card errors in the checkout',
    );
  });

  it('goes on with an archived project, which an administrator can see', async () => {
    const config = readOpenProjectConfig(
      new ConfigReader({
        openproject: {
          instances: [{ baseUrl, token: 'local-development-admin-token' }],
        },
      }),
    );
    const factory = new WorkPackageCollatorFactory({
      auth: mockServices.auth(),
      catalog: catalogServiceMock({
        entities: [project('payment-api'), project('old-shop')],
      }),
      client: new OpenProjectClient(config.instance),
      config,
      logger: mockServices.logger.mock(),
    });

    const documents: IndexableDocument[] = [];
    for await (const item of await factory.getCollator()) documents.push(item);
    expect(documents).not.toHaveLength(0);
  });
});
