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
import {
  buildProjectTree,
  findNode,
  projectsOf,
  type TreeNode,
} from './projectTree';

/** `component:shop` with its relations, such as `hasPart system:pay`. */
const entity = (
  ref: string,
  options: { project?: string; relations?: string[] } = {},
): Entity => {
  const [kind, name] = ref.split(':');
  const isProject = kind === 'project';
  const project = isProject ? name : options.project;
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: isProject ? 'Resource' : kind,
    metadata: {
      name,
      namespace: 'default',
      annotations: project ? { 'openproject.org/project': project } : {},
    },
    spec: isProject ? { type: 'openproject-project' } : {},
    relations: options.relations?.map(relation => {
      const [type, target] = relation.split(' ');
      const [targetKind, targetName] = target.split(':');
      return {
        type,
        targetRef: `${
          targetKind === 'project' ? 'resource' : targetKind
        }:default/${targetName}`,
      };
    }),
  };
};

/** The tree as indented lines. */
const draw = (node: TreeNode, indent = ''): string[] => [
  `${indent}${node.project ? node.id : node.title}`,
  ...node.children.flatMap(child => draw(child, `${indent}  `)),
];

const build = async (
  entities: Entity[],
  options: { relations?: string[]; maxDepth?: number } = {},
) => {
  const readEntities = jest.fn(async (refs: string[]) =>
    refs.map(ref =>
      entities.find(
        ({ kind, metadata }) =>
          `${kind.toLowerCase()}:default/${metadata.name}` === ref,
      ),
    ),
  );
  const tree = await buildProjectTree(entities[0], {
    annotationPrefix: 'openproject.org',
    instanceName: 'default',
    relations: ['hasPart', 'ownerOf'],
    maxDepth: 3,
    ...options,
    readEntities,
  });
  return { tree, lines: draw(tree), readEntities };
};

describe('buildProjectTree', () => {
  const projects = [
    entity('project:top', {
      relations: ['hasPart project:api', 'hasPart project:web'],
    }),
    entity('project:api', { relations: ['hasPart project:sdk'] }),
    entity('project:web'),
    entity('project:sdk'),
  ];

  it('shows an entity, what it leads to and the subprojects', async () => {
    const { tree, lines } = await build([
      entity('system:pay', {
        project: 'top',
        relations: [
          'trackedIn project:top',
          'hasPart component:shop',
          'hasPart component:unlinked',
        ],
      }),
      entity('component:shop', {
        project: 'web',
        relations: ['trackedIn project:web'],
      }),
      entity('component:unlinked'),
      ...projects,
    ]);

    // web is below top as well, but the shop names it.
    expect(lines).toEqual([
      'pay',
      '  project:top',
      '    project:api',
      '      project:sdk',
      '  shop',
      '    project:web',
    ]);
    expect(findNode(tree, 'project:api')).toMatchObject({
      entityRef: 'resource:default/api',
    });
    expect(projectsOf(tree)).toEqual(['top', 'api', 'sdk', 'web']);
    expect(projectsOf(findNode(tree, 'component:default/shop')!)).toEqual([
      'web',
    ]);
    expect(findNode(tree, 'component:default/unlinked')).toBeUndefined();
  });

  it('starts the tree of a project with the project', async () => {
    expect((await build(projects)).lines).toEqual([
      'project:top',
      '  project:api',
      '    project:sdk',
      '  project:web',
    ]);
  });

  it('keeps the projects of an owner below each other', async () => {
    const { lines } = await build([
      entity('group:team', {
        relations: [
          'ownerOf project:sdk',
          'ownerOf project:api',
          'ownerOf project:top',
          'ownerOf component:shop',
        ],
      }),
      entity('component:shop', { project: 'web' }),
      ...projects,
    ]);

    expect(lines).toEqual([
      'team',
      '  shop',
      '    project:web',
      '  project:top',
      '    project:api',
      '      project:sdk',
    ]);
  });

  it('has a project once when two ways lead to it', async () => {
    const { lines } = await build([
      entity('system:pay', {
        relations: ['hasPart component:one', 'hasPart component:two'],
      }),
      entity('component:one', { project: 'api' }),
      entity('component:two', { project: 'api,web' }),
    ]);

    expect(lines).toEqual([
      'pay',
      '  one',
      '    project:api',
      '  two',
      '    project:web',
    ]);
  });

  it('ends when entities or projects lead to each other', async () => {
    const { lines, readEntities } = await build(
      [
        entity('component:a', {
          project: 'x',
          relations: ['dependsOn component:b', 'trackedIn project:x'],
        }),
        entity('component:b', {
          project: 'y',
          relations: ['dependsOn component:a', 'trackedIn project:y'],
        }),
        entity('project:x', { relations: ['hasPart project:y'] }),
        entity('project:y', { relations: ['hasPart project:x'] }),
      ],
      { relations: ['dependsOn'], maxDepth: 50 },
    );

    expect(lines).toEqual(['a', '  project:x', '  b', '    project:y']);
    expect(readEntities).toHaveBeenCalledTimes(3);
  });

  it('goes only as deep as it is told', async () => {
    const chain = [
      entity('system:0', { relations: ['hasPart system:1'] }),
      entity('system:1', { project: 'one', relations: ['hasPart system:2'] }),
      entity('system:2', { project: 'two', relations: ['hasPart system:3'] }),
    ];

    expect((await build(chain, { maxDepth: 1 })).lines).toEqual([
      '0',
      '  1',
      '    project:one',
    ]);
    expect((await build(chain, { maxDepth: 0 })).lines).toEqual(['0']);
  });

  it('leaves out what the caller cannot read, with everything below', async () => {
    const { lines } = await build([
      entity('system:pay', {
        project: 'top',
        relations: ['trackedIn project:top', 'hasPart component:hidden'],
      }),
      projects[0],
      projects[2],
      projects[3],
    ]);

    expect(lines).toEqual(['pay', '  project:top', '    project:web']);
  });

  it('ignores entities with wrong annotations or another instance', async () => {
    const other = entity('component:other', { project: 'api' });
    other.metadata.annotations!['openproject.org/instance'] = 'second';
    const wrong = entity('component:wrong', { project: 'api,web' });
    wrong.metadata.annotations!['openproject.org/query-id'] = '5';

    expect(
      (
        await build([
          entity('system:pay', {
            relations: ['hasPart component:other', 'hasPart component:wrong'],
          }),
          other,
          wrong,
        ])
      ).lines,
    ).toEqual(['pay']);
  });
});
