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

import { ConfigReader } from '@backstage/config';
import type { JsonObject } from '@backstage/types';
import { readProviderConfig } from './providerConfig';

const read = (provider: JsonObject, name = 'default') =>
  readProviderConfig(
    new ConfigReader({
      catalog: { providers: { openproject: { [name]: provider } } },
    }),
    'default',
  );

describe('readProviderConfig', () => {
  it('has defaults', () => {
    expect(read({ defaultOwner: 'platform' })).toEqual({
      instanceName: 'default',
      schedule: { frequency: { minutes: 30 }, timeout: { minutes: 3 } },
      namespace: 'default',
      filter: { active: true, exclude: [], subtreeOf: [] },
      includeDescription: true,
      structure: new Map(),
      structureDepth: 0,
      owners: new Map(),
      defaultOwner: 'group:default/platform',
      fillSpecSystem: false,
    });
  });

  it('reads everything', () => {
    expect(
      read({
        schedule: { frequency: 'PT5M', timeout: 'PT1M' },
        namespace: 'projects',
        filter: { active: false, exclude: ['a'], subtreeOf: ['b'] },
        includeDescription: false,
        structure: [{ project: 'c', entity: 'system:payments' }],
        structureDepth: 2,
        owners: { d: 'user:default/dana' },
        defaultOwner: 'group:default/platform',
        fillSpecSystem: true,
      }),
    ).toMatchObject({
      schedule: { frequency: { minutes: 5 }, timeout: { minutes: 1 } },
      namespace: 'projects',
      filter: { active: false, exclude: ['a'], subtreeOf: ['b'] },
      includeDescription: false,
      structure: new Map([['c', 'system:default/payments']]),
      structureDepth: 2,
      owners: new Map([['d', 'user:default/dana']]),
      fillSpecSystem: true,
    });
  });

  it('is optional', () => {
    expect(readProviderConfig(new ConfigReader({}), 'default')).toBeUndefined();
  });

  it.each<[string, JsonObject, string, string]>([
    ['a missing owner', {}, 'default', 'defaultOwner'],
    [
      'an unknown instance',
      { defaultOwner: 'a' },
      'other',
      "'other' is not in openproject.instances",
    ],
    [
      'half a level',
      { defaultOwner: 'a', structureDepth: 0.5 },
      'default',
      'structureDepth must be 0 or a positive integer',
    ],
    [
      'structure that points at a project',
      {
        defaultOwner: 'a',
        structure: [{ project: 'c', entity: 'resource:default/c' }],
      },
      'default',
      'which is the entity of an OpenProject project',
    ],
  ])('refuses %s', (_name, provider, instance, message) => {
    expect(() => read(provider, instance)).toThrow(message);
  });
});
