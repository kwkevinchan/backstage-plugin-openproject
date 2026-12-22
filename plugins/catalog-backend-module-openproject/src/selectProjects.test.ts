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

import { projectsOf } from './__testUtils__/projects';
import { selectProjects } from './selectProjects';

type Config = Parameters<typeof selectProjects>[1];

const select = (
  projects: ReturnType<typeof projectsOf>,
  config: Partial<Omit<Config, 'filter'>> & {
    filter?: Partial<Config['filter']>;
  } = {},
) =>
  selectProjects(projects, {
    structure: new Map(),
    structureDepth: 0,
    ...config,
    filter: { active: true, exclude: [], subtreeOf: [], ...config.filter },
  }).map(({ project, parent, structureEntity }) => [
    project.identifier,
    parent,
    structureEntity,
  ]);

const tree = projectsOf(
  'division',
  'division/payments',
  'division/payments/api',
  'division/payments/api/sdk',
  'notes',
  'notes/drafts',
);

describe('selectProjects', () => {
  it('takes all projects with their parents', () => {
    expect(select(tree)).toEqual([
      ['division', undefined, undefined],
      ['payments', 'division', undefined],
      ['api', 'payments', undefined],
      ['sdk', 'api', undefined],
      ['notes', undefined, undefined],
      ['drafts', 'notes', undefined],
    ]);
  });

  it('leaves out structure and hands its entity down', () => {
    const structure = new Map([
      ['division', 'group:default/division'],
      ['api', 'group:default/api'],
    ]);

    expect(select(tree, { structure })).toEqual([
      ['payments', undefined, 'group:default/division'],
      // Over the structure in between to the next one that is there.
      ['sdk', 'payments', 'group:default/api'],
      ['notes', undefined, undefined],
      ['drafts', 'notes', undefined],
    ]);
  });

  it('takes levels from the top as structure', () => {
    expect(select(tree, { structureDepth: 2 })).toEqual([
      ['api', undefined, undefined],
      ['sdk', 'api', undefined],
    ]);
    expect(
      select(tree, {
        structureDepth: 2,
        structure: new Map([['division', 'group:default/division']]),
      })[0],
    ).toEqual(['api', undefined, 'group:default/division']);
  });

  it('leaves out projects with everything below them', () => {
    expect(select(tree, { filter: { exclude: ['payments'] } })).toEqual([
      ['division', undefined, undefined],
      ['notes', undefined, undefined],
      ['drafts', 'notes', undefined],
    ]);
  });

  it('can be limited to a part of the tree', () => {
    expect(
      select(tree, { filter: { subtreeOf: ['payments'], exclude: ['sdk'] } }),
    ).toEqual([
      ['payments', undefined, undefined],
      ['api', 'payments', undefined],
    ]);
  });

  it('gets the owner from above the part of the tree', () => {
    expect(
      select(tree, {
        filter: { subtreeOf: ['api'] },
        structure: new Map([['division', 'group:default/division']]),
      }),
    ).toEqual([
      ['api', undefined, 'group:default/division'],
      ['sdk', 'api', 'group:default/division'],
    ]);
  });

  it('leaves out archived projects', () => {
    const projects = projectsOf('a', 'b');
    projects[1].active = false;

    expect(select(projects)).toEqual([['a', undefined, undefined]]);
    expect(select(projects, { filter: { active: false } })).toHaveLength(2);
  });

  it('looks past a project that the bot cannot see', () => {
    const projects = projectsOf('top', 'top/?/part');

    expect(select(projects)[1]).toEqual(['part', 'top', undefined]);
    // It counts as a level.
    expect(select(projects, { structureDepth: 2 })).toEqual([
      ['part', undefined, undefined],
    ]);
  });
});
