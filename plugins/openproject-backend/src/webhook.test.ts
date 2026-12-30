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

import { createHmac } from 'node:crypto';
import type { Server } from 'node:http';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import request from 'supertest';
import { component, startOpenProjectBackend } from './__testUtils__/backend';
import { collection, FakeOpenProject } from './__testUtils__/FakeOpenProject';

const SECRET = 'shared-secret';
const project = {
  _type: 'Project',
  active: true,
  id: 37,
  identifier: 'api',
  name: 'API',
  _links: {},
};
const workPackage = {
  _type: 'WorkPackage',
  id: 92,
  subject: 'Add the refund endpoint',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-02T00:00:00Z',
  _links: {
    project: { href: '/api/v3/projects/37', title: 'API' },
    type: { href: '/api/v3/types/4', title: 'Feature' },
    status: { href: '/api/v3/statuses/7', title: 'In progress' },
  },
};

function answer({ url }: { url: URL }): object | undefined {
  const path = url.pathname.replace('/api/v3', '');
  if (path === '/workspaces/api') return project;
  if (path === '/work_packages/92') {
    return { ...workPackage, _embedded: { project } };
  }
  if (path === '/statuses') {
    return collection([{ id: 7, name: 'In progress', isClosed: false }]);
  }
  return /^\/(relations|work_packages|workspaces)/.test(path)
    ? collection([])
    : undefined;
}

describe('the webhook', () => {
  const fake = new FakeOpenProject(answer);
  const events = mockServices.events.mock();
  let server: Server;
  let stop: () => Promise<void>;

  const start = async (webhookSecret?: string) => {
    const baseUrl = await fake.start();
    const backend = await startOpenProjectBackend({
      instance: { baseUrl, token: 'x', webhookSecret },
      entities: [component('api', { 'openproject.org/project': 'api' })],
      events,
    });
    stop = () => backend.stop();
    server = backend.server as unknown as Server;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    fake.requests.length = 0;
  });
  afterEach(async () => {
    await stop();
    fake.stop();
  });

  const sign = (body: string, secret = SECRET) =>
    `sha1=${createHmac('sha1', secret).update(body).digest('hex')}`;
  /** Sends what OpenProject would send, without any Backstage credentials. */
  const send = (
    payload: object | string,
    options: { signature?: string; instance?: string } = {},
  ) => {
    const body =
      typeof payload === 'string' ? payload : JSON.stringify(payload);
    return request(server)
      .post(`/api/openproject/webhook/${options.instance ?? 'default'}`)
      .set('content-type', 'application/json')
      .set('x-op-signature', options.signature ?? sign(body))
      .send(body);
  };

  const PATHS = [
    'summary',
    'work-packages',
    'work-packages/92',
    'work-packages/92/activities',
  ];
  /** Reads all pages and returns those that asked OpenProject again. */
  const readPages = async () => {
    const fresh: string[] = [];
    for (const path of PATHS) {
      const count = fake.requests.length;
      const { status } = await request(server)
        .get(`/api/openproject/entity/component/default/api/${path}`)
        .set('authorization', mockCredentials.user.header());
      expect(status).toBe(200);
      if (fake.requests.length > count) fresh.push(path);
    }
    return fresh;
  };

  it.each([
    [
      'a work package',
      { action: 'work_package:updated', work_package: workPackage },
      PATHS,
    ],
    [
      'a comment',
      {
        action: 'work_package_comment:comment',
        activity: {
          id: 5,
          _links: { workPackage: { href: '/api/v3/work_packages/92' } },
        },
      },
      ['work-packages/92', 'work-packages/92/activities'],
    ],
    [
      'a work package of another project',
      {
        action: 'work_package:created',
        work_package: {
          ...workPackage,
          id: 93,
          _links: { project: { href: '/api/v3/projects/38' } },
        },
      },
      [],
    ],
    ['something else', { action: 'attachment:created', attachment: {} }, []],
  ])('reads again what %s changes', async (_name, payload, expected) => {
    await start(SECRET);
    await readPages();
    expect(await readPages()).toEqual([]);

    expect((await send(payload)).status).toBe(204);

    expect(await readPages()).toEqual(expected);
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('passes on that a project changed', async () => {
    await start(SECRET);
    await readPages();

    expect((await send({ action: 'project:updated', project })).status).toBe(
      204,
    );

    expect(events.publish).toHaveBeenCalledWith({
      topic: 'openproject.webhook',
      eventPayload: { instance: 'default', projectId: 37 },
    });
    expect(await readPages()).toEqual(['summary', 'work-packages']);
    // The name of the project too.
    expect(
      fake.requests.filter(({ url }) => url.pathname.endsWith('/api')),
    ).toHaveLength(2);
  });

  it('believes nothing without the right signature', async () => {
    await start(SECRET);
    await readPages();
    const payload = {
      action: 'work_package:updated',
      work_package: workPackage,
    };
    const right = sign(JSON.stringify(payload));

    for (const signature of [
      '',
      'sha1=',
      sign(JSON.stringify(payload), 'other'),
      right.replace('sha1=', ''),
      `${right}0`,
    ]) {
      expect((await send(payload, { signature })).status).toBe(401);
    }
    // Another body with the signature of this one.
    expect((await send({ project }, { signature: right })).status).toBe(401);
    expect(await readPages()).toEqual([]);
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('answers what it cannot use', async () => {
    await start(SECRET);

    expect((await send({}, { instance: 'second' })).status).toBe(404);
    expect((await send('no json')).status).toBe(400);
    expect((await send('')).status).toBe(400);
  });

  it('does not exist without a secret', async () => {
    await start();

    expect((await send({ project })).status).toBe(404);
    expect(events.publish).not.toHaveBeenCalled();
  });
});
