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

import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { createBackend } from '@backstage/backend-defaults';
import { createBackendModule } from '@backstage/backend-plugin-api';
import { mockServices } from '@backstage/backend-test-utils';
import authPlugin from '@backstage/plugin-auth-backend';
import guestProvider from '@backstage/plugin-auth-backend-module-guest-provider';
import catalogPlugin from '@backstage/plugin-catalog-backend';
import templateKind from '@backstage/plugin-catalog-backend-module-scaffolder-entity-model';
import scaffolderPlugin from '@backstage/plugin-scaffolder-backend';
import {
  createTemplateAction,
  scaffolderActionsExtensionPoint,
} from '@backstage/plugin-scaffolder-node';
import request from 'supertest';
import { openProjectPlugin } from './plugin';

/**
 * Runs the example template of examples/templates against the OpenProject
 * test server, with the real Scaffolder, catalog and tokens between plugins:
 *
 *   yarn openproject:up
 *   OPENPROJECT_TEST_URL=http://localhost:8080 yarn test --runInBand contract
 */
const baseUrl = process.env.OPENPROJECT_TEST_URL;
const describeWithServer = baseUrl ? describe : describe.skip;

const BACKSTAGE = 'http://localhost:7018';
const TEMPLATE = resolve(
  __dirname,
  '../../../examples/templates/new-service/template.yaml',
);

const openProject = async (method: string, path: string) => {
  const response = await fetch(`${baseUrl}/api/v3${path}`, {
    method,
    headers: {
      authorization: `Basic ${btoa('apikey:local-development-admin-token')}`,
      'content-type': 'application/json',
    },
  });
  return response.status === 204 ? undefined : response.json();
};

const waitFor = async <T>(
  read: () => Promise<T | undefined>,
  what: string,
): Promise<T> => {
  const end = Date.now() + 60_000;
  for (;;) {
    const value = await read();
    if (value !== undefined) return value;
    if (Date.now() > end) throw new Error(`Waited too long for ${what}`);
    await new Promise(done => {
      setTimeout(done, 500);
    });
  }
};

describeWithServer('the example template', () => {
  const name = `new-service-${Date.now()}`;
  let github: Server;
  let catalogInfo = '';
  let stop: () => Promise<void>;
  let userToken: string;

  const get = (path: string) =>
    request(BACKSTAGE).get(path).set('authorization', `Bearer ${userToken}`);

  beforeAll(async () => {
    // Takes the place of GitHub: has the one file that the catalog reads.
    github = createServer((_, response) => {
      response.end(catalogInfo);
    });
    await new Promise<void>(done => {
      github.listen(0, done);
    });
    const publish = createBackendModule({
      pluginId: 'scaffolder',
      moduleId: 'publish-for-test',
      register(env) {
        env.registerInit({
          deps: { actions: scaffolderActionsExtensionPoint },
          async init({ actions }) {
            actions.addActions(
              createTemplateAction({
                id: 'publish:github',
                schema: {
                  input: { repoUrl: z => z.string() },
                  output: { repoContentsUrl: z => z.string() },
                },
                async handler(ctx) {
                  catalogInfo = await readFile(
                    join(ctx.workspacePath, 'catalog-info.yaml'),
                    'utf8',
                  );
                  ctx.output(
                    'repoContentsUrl',
                    `https://github.test/acme/${name}/blob/main`,
                  );
                },
              }),
            );
          },
        });
      },
    });

    const backend = createBackend();
    backend.add(
      mockServices.rootConfig.factory({
        data: {
          app: { baseUrl: 'http://localhost:3000' },
          backend: {
            baseUrl: BACKSTAGE,
            listen: { port: 7018 },
            database: { client: 'better-sqlite3', connection: ':memory:' },
            actions: { pluginSources: ['openproject'] },
          },
          auth: {
            providers: { guest: { dangerouslyAllowOutsideDevelopment: true } },
          },
          integrations: {
            github: [
              {
                host: 'github.test',
                apiBaseUrl: `http://localhost:${
                  (github.address() as AddressInfo).port
                }`,
              },
            ],
          },
          catalog: {
            rules: [{ allow: ['Component', 'Template'] }],
            locations: [{ type: 'file', target: TEMPLATE }],
          },
          openproject: {
            instances: [{ baseUrl, token: 'local-development-bot-token' }],
            write: { enabled: true, allowedPlugins: ['scaffolder'] },
          },
        },
      }),
    );
    backend.add(mockServices.rootLogger.factory());
    backend.add(authPlugin);
    backend.add(guestProvider);
    backend.add(catalogPlugin);
    backend.add(templateKind);
    backend.add(scaffolderPlugin);
    backend.add(publish);
    backend.add(openProjectPlugin);
    await backend.start();
    stop = () => backend.stop();

    const { body } = await request(BACKSTAGE)
      .get('/api/auth/guest/refresh')
      .expect(200);
    userToken = body.backstageIdentity.token;
    await waitFor(async () => {
      const { status } = await get(
        '/api/catalog/entities/by-name/template/default/new-service',
      );
      return status === 200 || undefined;
    }, 'the template');
  }, 90_000);

  afterAll(async () => {
    await openProject('DELETE', `/projects/${name}`);
    await stop?.();
    github?.close();
  });

  it('creates a project, its first work package and the annotation', async () => {
    const { body: started } = await request(BACKSTAGE)
      .post('/api/scaffolder/v2/tasks')
      .set('authorization', `Bearer ${userToken}`)
      .send({
        templateRef: 'template:default/new-service',
        values: {
          name,
          owner: 'guests',
          repoUrl: `github.test?owner=acme&repo=${name}`,
        },
      })
      .expect(201);

    const status = await waitFor(async () => {
      const { body } = await get(`/api/scaffolder/v2/tasks/${started.id}`);
      return ['open', 'processing'].includes(body.status)
        ? undefined
        : (body.status as string);
    }, 'the end of the task');
    const { body: events } = await get(
      `/api/scaffolder/v2/tasks/${started.id}/events?after=0`,
    );
    if (status !== 'completed') {
      throw new Error(
        events
          .map((event: { body: { message: string } }) => event.body.message)
          .join('\n'),
      );
    }

    expect(catalogInfo).toContain(`openproject.org/project: ${name}`);
    const project = await openProject('GET', `/projects/${name}`);
    expect(project).toMatchObject({
      identifier: name,
      _links: { parent: { title: 'Payments' } },
    });
    const { _embedded } = await openProject(
      'GET',
      `/projects/${name}/work_packages`,
    );
    expect(_embedded.elements).toMatchObject([{ subject: 'Set up CI' }]);
    expect(events.at(-1).body.output.links).toMatchObject([
      { url: `${baseUrl}/projects/${name}` },
      { url: `${baseUrl}/work_packages/${_embedded.elements[0].id}` },
      { entityRef: `component:default/${name}` },
    ]);
  }, 90_000);
});
