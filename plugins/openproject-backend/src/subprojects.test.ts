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
import { findSubprojects } from './subprojects';

const ref = (name: string) => `resource:default/${name}`;

const project = (name: string, ...parts: string[]): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name, annotations: { 'openproject.org/project': name } },
  spec: { type: 'openproject-project' },
  relations: parts.map(part => ({ type: 'hasPart', targetRef: ref(part) })),
});

const component = (...projects: string[]): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: { name: 'shop' },
  relations: projects.map(name => ({
    type: 'trackedIn',
    targetRef: ref(name),
  })),
});

const find = async (entity: Entity, ...readable: Entity[]) => {
  const readEntities = jest.fn(async (refs: string[]) =>
    refs.map(item =>
      readable.find(({ metadata }) => ref(metadata.name) === item),
    ),
  );
  const found = await findSubprojects(entity, {
    annotationPrefix: 'openproject.org',
    readEntities,
  });
  return { found, reads: readEntities.mock.calls.length };
};

describe('findSubprojects', () => {
  const tree = [
    project('a', 'b', 'c'),
    project('b', 'd'),
    project('c'),
    project('d'),
  ];

  it('goes down all levels, one read for each', async () => {
    expect(await find(tree[0], ...tree)).toEqual({
      found: ['b', 'c', 'd'],
      reads: 2,
    });
  });

  it('starts with the projects that another entity names', async () => {
    expect((await find(component('b', 'c'), ...tree)).found).toEqual(['d']);
  });

  it('leaves out what the caller cannot read, with everything below', async () => {
    expect((await find(tree[0], tree[2], tree[3])).found).toEqual(['c']);
  });

  it('ignores parts that are no projects', async () => {
    const other = { ...project('x'), spec: { type: 'database' } };

    expect((await find(project('a', 'x'), other)).found).toEqual([]);
  });

  it('ends when projects contain each other', async () => {
    expect(
      (await find(component('a'), project('a', 'b'), project('b', 'a'))).found,
    ).toEqual(['b']);
  });

  it('reads nothing for an entity without projects in the catalog', async () => {
    expect(await find(component())).toEqual({ found: [], reads: 0 });
  });
});
