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
import type { Entity } from '@backstage/catalog-model';
import catalogPlugin from '@backstage/plugin-catalog-backend';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { createBackendModule } from '@backstage/backend-plugin-api';
import request from 'supertest';
import catalogModuleOpenProject from '.';

/**
 * Imports the projects of the OpenProject test server into a real catalog,
 * see docker/openproject/seed.mjs for the data:
 *
 *   yarn openproject:up
 *   OPENPROJECT_TEST_URL=http://localhost:8080 yarn test --runInBand contract
 */
const baseUrl = process.env.OPENPROJECT_TEST_URL;
const describeWithServer = baseUrl ? describe : describe.skip;

const handWritten: Entity[] = [
  { kind: 'Group', name: 'division', spec: { type: 'team', children: [] } },
  { kind: 'Group', name: 'platform', spec: { type: 'team', children: [] } },
  {
    kind: 'Domain',
    name: 'money',
    project: 'payments',
    spec: { owner: 'platform' },
  },
  {
    kind: 'Component',
    name: 'shop',
    project: 'payment-api,payment-web',
    spec: { type: 'website', lifecycle: 'production', owner: 'platform' },
  },
].map(({ kind, name, project, spec }) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: {
    name,
    annotations: {
      'backstage.io/managed-by-location': 'url:https://example.com/a',
      'backstage.io/managed-by-origin-location': 'url:https://example.com/a',
      ...(project && { 'openproject.org/project': project }),
    },
  },
  spec: spec as Entity['spec'],
}));

/** Adds the entities that people would keep in their repositories. */
const handWrittenModule = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'hand-written',
  register(env) {
    env.registerInit({
      deps: { processing: catalogProcessingExtensionPoint },
      async init({ processing }) {
        processing.addEntityProvider({
          getProviderName: () => 'hand-written',
          connect: connection =>
            connection.applyMutation({
              type: 'full',
              entities: handWritten.map(entity => ({ entity })),
            }),
        });
      },
    });
  },
});

describeWithServer('the import with an OpenProject server', () => {
  let server: Server;
  let stop: () => Promise<void>;

  afterAll(() => stop());

  beforeAll(async () => {
    const backend = await startTestBackend({
      features: [
        catalogPlugin,
        handWrittenModule,
        catalogModuleOpenProject,
        // The one for tests runs a task only once.
        schedulerServiceFactory,
        mockServices.rootConfig.factory({
          data: {
            backend: {
              database: { client: 'better-sqlite3', connection: ':memory:' },
            },
            openproject: {
              instances: [{ baseUrl, token: 'local-development-bot-token' }],
            },
            catalog: {
              processingInterval: { seconds: 1 },
              providers: {
                openproject: {
                  default: {
                    schedule: {
                      frequency: { seconds: 2 },
                      timeout: { minutes: 1 },
                    },
                    filter: { exclude: ['internal-notes'] },
                    structure: [
                      { project: 'engineering', entity: 'group:division' },
                    ],
                    defaultOwner: 'platform',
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
  });

  const readEntities = async (): Promise<Map<string, Entity>> => {
    const { body } = await request(server)
      .get('/api/catalog/entities')
      .set('authorization', mockCredentials.service.header());
    return new Map(
      (body as Entity[]).map(entity => [
        `${entity.kind}:${entity.metadata.name}`,
        entity,
      ]),
    );
  };

  const relationsOf = (entity: Entity | undefined) =>
    entity?.relations?.map(({ type, targetRef }) => `${type} ${targetRef}`) ??
    [];

  /** The catalog processes entities in the background. */
  const eventually = async (check: () => Promise<void>) => {
    const end = Date.now() + 50_000;
    for (;;) {
      try {
        await check();
        return;
      } catch (error) {
        if (Date.now() > end) throw error;
        await new Promise(resolve => {
          setTimeout(resolve, 500);
        });
      }
    }
  };

  it('has the projects, their owners and their relations', async () => {
    await eventually(async () => {
      const entities = await readEntities();
      expect(
        [...entities.keys()].filter(key => key.startsWith('Resource:')).sort(),
      ).toEqual([
        // Not there: engineering is structure, internal-notes is left out with
        // internal-drafts, old-shop is archived, hidden-plans is hidden.
        'Resource:marketing',
        'Resource:payment-api',
        'Resource:payment-web',
        'Resource:payments',
      ]);
      expect(entities.get('Resource:marketing')!.spec!.owner).toBe(
        'group:default/platform',
      );
      expect(relationsOf(entities.get('Resource:payments')).sort()).toEqual([
        'hasPart resource:default/payment-api',
        'hasPart resource:default/payment-web',
        'ownedBy group:default/division',
        'tracks domain:default/money',
      ]);
      expect(relationsOf(entities.get('Resource:payment-api')).sort()).toEqual([
        'ownedBy group:default/division',
        'partOf resource:default/payments',
        'tracks component:default/shop',
      ]);
      expect(relationsOf(entities.get('Component:shop')).sort()).toEqual([
        'ownedBy group:default/platform',
        'trackedIn resource:default/payment-api',
        'trackedIn resource:default/payment-web',
      ]);
    });
  }, 60_000);
});
