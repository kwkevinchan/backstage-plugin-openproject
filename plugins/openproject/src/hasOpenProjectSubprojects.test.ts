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
import { hasOpenProjectSubprojects } from './hasOpenProjectSubprojects';

const entity = (type: string, ...relations: string[]): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name: 'x' },
  spec: { type },
  relations: relations.map(relation => ({
    type: relation,
    targetRef: 'resource:default/y',
  })),
});

it('is true only for a project with parts', () => {
  expect(
    hasOpenProjectSubprojects(entity('openproject-project', 'hasPart')),
  ).toBe(true);
  expect(
    hasOpenProjectSubprojects(entity('openproject-project', 'partOf')),
  ).toBe(false);
  expect(hasOpenProjectSubprojects(entity('database', 'hasPart'))).toBe(false);
});
