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
import openProjectPlugin from '@kwkevinchan/backstage-plugin-openproject-backend';
import request from 'supertest';
import { scaffolderModuleOpenProject } from './module';

/**
 * Runs the example template twice with the same identifier against the
 * OpenProject test server, with scaffolderModuleOpenProject installed:
 *
 *   yarn openproject:up
 *   OPENPROJECT_TEST_URL=http://localhost:8080 yarn test --runInBand contract
 */
const baseUrl = process.env.OPENPROJECT_TEST_URL;
const describeWithServer = baseUrl ? describe : describe.skip;

const BACKSTAGE = 'http://localhost:7019';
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

describeWithServer('the example template with scaffolder module', () => {
  const name = `scaffolder-mod-${Date.now()}`;
  let github: Server;
  let catalogInfo = '';
  let stop: () => Promise<void>;
  let userToken: string;

  const get = (path: string) =>
    request(BACKSTAGE).get(path).set('authorization', `Bearer ${userToken}`);

  const runTemplate = async () => {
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
    return { status, events };
  };

  beforeAll(async () => {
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
            listen: { port: 7019 },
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
    backend.add(scaffolderModuleOpenProject);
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

  it('completes the first run and surfaces the refusal reason on the duplicate run', async () => {
    const first = await runTemplate();
    if (first.status !== 'completed') {
      throw new Error(
        first.events
          .map((event: { body: { message: string } }) => event.body.message)
          .join('\n'),
      );
    }

    const second = await runTemplate();
    expect(second.status).toBe('failed');
    const messages = second.events
      .map(
        (event: {
          body?: { message?: string; error?: { message?: string } };
        }) =>
          [event.body?.message, event.body?.error?.message]
            .filter(Boolean)
            .join('\n'),
      )
      .join('\n');
    expect(messages).toContain('has already been taken');
  }, 120_000);
});
