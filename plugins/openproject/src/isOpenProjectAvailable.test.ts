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
import { configApiRef } from '@backstage/core-plugin-api';
import { TestApiRegistry } from '@backstage/test-utils';
import { isOpenProjectAvailable } from './isOpenProjectAvailable';
import { isOpenProjectTreeAvailable } from './isOpenProjectTreeAvailable';

const entity = (annotations?: Record<string, string>) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: { name: 'payments', annotations },
});

describe('isOpenProjectAvailable', () => {
  it('needs the project annotation', () => {
    expect(isOpenProjectAvailable(entity())).toBe(false);
    expect(
      isOpenProjectAvailable(entity({ 'openproject.org/query-id': '1' })),
    ).toBe(false);
    expect(
      isOpenProjectAvailable(entity({ 'openproject.org/project': 'payments' })),
    ).toBe(true);
  });

  it('uses the prefix of the configuration', () => {
    const apis = TestApiRegistry.from([
      configApiRef,
      new ConfigReader({ openproject: { annotationPrefix: 'op.example.com' } }),
    ]);

    expect(
      isOpenProjectAvailable(entity({ 'op.example.com/project': 'payments' }), {
        apis,
      }),
    ).toBe(true);
    expect(
      isOpenProjectAvailable(
        entity({ 'openproject.org/project': 'payments' }),
        { apis },
      ),
    ).toBe(false);
  });
});

describe('isOpenProjectTreeAvailable', () => {
  it('needs the annotation or a kind of the configuration', () => {
    const apis = TestApiRegistry.from([
      configApiRef,
      new ConfigReader({
        openproject: { tree: { showOn: [{ kind: 'group' }] } },
      }),
    ]);
    const linked = entity({ 'openproject.org/project': 'payments' });
    const group = { ...entity(), kind: 'Group' };

    expect(isOpenProjectTreeAvailable(entity(), { apis })).toBe(false);
    expect(isOpenProjectTreeAvailable(linked, { apis })).toBe(true);
    expect(isOpenProjectTreeAvailable(group, { apis })).toBe(true);
    // As from a route of the entity layout.
    expect(isOpenProjectTreeAvailable(group)).toBe(false);
    expect(isOpenProjectTreeAvailable(linked)).toBe(true);
  });
});
