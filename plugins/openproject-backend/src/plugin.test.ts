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

import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import request from 'supertest';
import openProjectPlugin from '.';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';

const start = (instances: object[]) =>
  startTestBackend({
    features: [
      openProjectPlugin,
      catalogServiceMock.factory(),
      mockServices.rootConfig.factory({ data: { openproject: { instances } } }),
    ],
  });

describe('openProjectPlugin', () => {
  it('serves the health route without credentials', async () => {
    const { server } = await start([
      { baseUrl: 'https://openproject.example.com', token: 'bot-token' },
    ]);

    const response = await request(server)
      .get('/api/openproject/health')
      .set('authorization', mockCredentials.none.header());

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('does not start with more than one instance', async () => {
    const instance = { baseUrl: 'https://a.example.com', token: 'bot-token' };

    await expect(
      start([instance, { ...instance, name: 'other' }]),
    ).rejects.toThrow('supports exactly one instance, got 2');
  });
});
