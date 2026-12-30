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

import type { Entity } from '@backstage/catalog-model';
import { OpenProjectBackendClient } from './api';

const entity: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: { name: 'shop' },
};

const setup = (response: Response) =>
  new OpenProjectBackendClient({
    discoveryApi: { getBaseUrl: async () => 'http://backend/openproject' },
    fetchApi: { fetch: async () => response },
  });

describe('an error of the backend', () => {
  it('has the message of the backend', async () => {
    const api = setup(
      Response.json(
        {
          error: { name: 'InputError', message: 'Subject is taken.' },
          response: { statusCode: 400 },
        },
        { status: 400 },
      ),
    );

    await expect(api.getWorkPackage(entity, 1)).rejects.toMatchObject({
      message: 'Subject is taken.',
      statusCode: 400,
      cause: { name: 'InputError' },
    });
  });

  it('does not show the page of a proxy', async () => {
    const api = setup(
      new Response('<html>Bad gateway</html>', { status: 502 }),
    );

    await expect(api.getWorkPackage(entity, 1)).rejects.toThrow(
      /^Request failed with 502/,
    );
  });
});

describe('the authorization of the user', () => {
  it('starts with a cookie, and knows where the answer comes from', async () => {
    const fetchMock = jest.fn(async (_url: string, _init?: RequestInit) =>
      Response.json({ url: 'https://op.example.com/oauth/authorize' }),
    );
    const api = new OpenProjectBackendClient({
      discoveryApi: {
        getBaseUrl: async () => 'http://backend/api/openproject',
      },
      fetchApi: { fetch: fetchMock as unknown as typeof fetch },
    });

    expect(await api.startUserAuth()).toEqual({
      url: 'https://op.example.com/oauth/authorize',
      backendOrigin: 'http://backend',
    });
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      credentials: 'include',
    });
  });

  it.each([
    ['authorization_expired', ['authorization_expired']],
    ['not_connected', ['not_connected']],
    ['no_permission', []],
  ])('tells after %s that it is lost: %j', async (code, told) => {
    const api = setup(
      Response.json(
        {
          error: { name: 'NotAllowedError', message: 'x', code },
          response: { statusCode: 403 },
        },
        { status: 403 },
      ),
    );
    const lost: string[] = [];
    api.onAuthorizationLost = reason => lost.push(reason);

    await expect(api.getWorkPackage(entity, 1)).rejects.toThrow();
    expect(lost).toEqual(told);
  });
});
