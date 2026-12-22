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
import { findTrackingSystems } from './trackingSystems';

const entity = (kind: string, projects: string, system?: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name: 'x', namespace: 'default', annotations: { projects } },
  spec: { system },
});

const find = (...entities: Entity[]) =>
  Object.fromEntries(
    findTrackingSystems(entities, item =>
      item.metadata.annotations!.projects.split(','),
    ),
  );

describe('findTrackingSystems', () => {
  it('finds the System that all Components of a project share', () => {
    expect(
      find(
        entity('Component', 'a,b', 'shop'),
        entity('Component', 'a', 'system:default/shop'),
      ),
    ).toEqual({ a: 'system:default/shop', b: 'system:default/shop' });
  });

  it.each([
    ['another System', entity('Component', 'a', 'bank')],
    ['no System', entity('Component', 'a')],
    ['another kind', entity('Resource', 'a', 'shop')],
    ['the System itself', entity('System', 'a')],
  ])('finds none when there is %s', (_name, other) => {
    const component = entity('Component', 'a', 'shop');

    expect(find(component, other)).toEqual({});
    expect(find(other, component)).toEqual({});
  });
});
