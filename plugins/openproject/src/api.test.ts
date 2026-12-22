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
