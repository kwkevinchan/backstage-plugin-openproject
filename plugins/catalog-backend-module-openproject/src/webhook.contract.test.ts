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

import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { schedulerServiceFactory } from '@backstage/backend-defaults/scheduler';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import catalogPlugin from '@backstage/plugin-catalog-backend';
import { eventsServiceFactory } from '@backstage/plugin-events-node';
import openProjectPlugin from '@kwkevinchan/backstage-plugin-openproject-backend';
import catalogModuleOpenProject from '.';

/**
 * Changes something in the OpenProject test server and waits until its
 * webhook brings the change. Nothing else can: the import runs once and the
 * cache keeps its answers for longer than the test takes.
 *
 *   yarn openproject:up
 *   OPENPROJECT_TEST_URL=http://localhost:8080 yarn test --runInBand contract
 */
const baseUrl = process.env.OPENPROJECT_TEST_URL;
const describeWithServer = baseUrl ? describe : describe.skip;

/** Where docker/openproject/setup.rb sends a webhook for the tests. */
const PORT = 7017;

const readBackstage = async (path: string): Promise<any> => {
  const response = await fetch(`http://localhost:${PORT}/api/${path}`, {
    headers: { authorization: mockCredentials.user.header() },
  });
  expect(response.status).toBe(200);
  return response.json();
};

const changeOpenProject = async (
  method: string,
  path: string,
  body?: object,
): Promise<any> => {
  const response = await fetch(`${baseUrl}/api/v3/${path}`, {
    method,
    headers: {
      authorization: `Basic ${btoa('apikey:local-development-admin-token')}`,
      'content-type': 'application/json',
    },
    body: body && JSON.stringify(body),
  });
  expect(response.ok).toBe(true);
  return response.status === 204 ? undefined : response.json();
};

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

describeWithServer('the webhook of an OpenProject server', () => {
  let entrance: Server;
  let stop: () => Promise<void>;
  const undo: (() => Promise<unknown>)[] = [];

  beforeAll(async () => {
    const backend = await startTestBackend({
      features: [
        catalogPlugin,
        openProjectPlugin,
        catalogModuleOpenProject,
        eventsServiceFactory,
        schedulerServiceFactory,
        mockServices.rootConfig.factory({
          data: {
            backend: {
              database: { client: 'better-sqlite3', connection: ':memory:' },
            },
            openproject: {
              instances: [
                {
                  baseUrl,
                  token: 'local-development-bot-token',
                  webhookSecret: 'local-development-webhook-secret',
                  cacheTtl: { hours: 1 },
                },
              ],
            },
            catalog: {
              processingInterval: { seconds: 1 },
              providers: {
                openproject: {
                  default: {
                    schedule: {
                      frequency: { hours: 1 },
                      timeout: { minutes: 1 },
                    },
                    defaultOwner: 'platform',
                  },
                },
              },
            },
          },
        }),
      ],
    });
    // The backend for tests takes any free port, the webhook needs this one.
    const { port } = backend.server.address() as AddressInfo;
    entrance = createServer((req, res) => {
      const { method, headers, url } = req;
      const forward = request({ port, method, headers, path: url }, answer => {
        res.writeHead(answer.statusCode!, answer.headers);
        answer.pipe(res);
      });
      req.pipe(forward);
    }).listen(PORT);
    stop = () => backend.stop();
  });

  afterAll(async () => {
    for (const step of undo) await step();
    entrance.close();
    await stop();
  });

  const readTitle = async () =>
    (await readBackstage('catalog/entities/by-name/resource/default/marketing'))
      .metadata.title;
  const readSubjects = async () =>
    (
      await readBackstage(
        'openproject/entity/resource/default/marketing/work-packages?pageSize=100',
      )
    ).items.map(({ subject }: { subject: string }) => subject);

  it('brings a new work package and the new name of a project', async () => {
    await eventually(async () => {
      expect(await readTitle()).toBe('Marketing');
    });
    expect(await readSubjects()).not.toContain('Print the posters');

    const { id } = await changeOpenProject(
      'POST',
      'projects/marketing/work_packages',
      { subject: 'Print the posters' },
    );
    undo.push(() => changeOpenProject('DELETE', `work_packages/${id}`));
    await eventually(async () => {
      expect(await readSubjects()).toContain('Print the posters');
    });

    await changeOpenProject('PATCH', 'projects/marketing', {
      name: 'Marketing and events',
    });
    undo.push(() =>
      changeOpenProject('PATCH', 'projects/marketing', { name: 'Marketing' }),
    );
    await eventually(async () => {
      expect(await readTitle()).toBe('Marketing and events');
    });
  }, 120_000);

  it('brings a new project', async () => {
    // Public, because the bot is not a member yet when the webhook comes.
    await changeOpenProject('POST', 'projects', {
      name: 'Spring fair',
      identifier: 'spring-fair',
      public: true,
    });
    undo.push(() => changeOpenProject('DELETE', 'projects/spring-fair'));

    await eventually(async () => {
      const { metadata } = await readBackstage(
        'catalog/entities/by-name/resource/default/spring-fair',
      );
      expect(metadata.title).toBe('Spring fair');
    });
  }, 60_000);
});
