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
  halLinkId,
  type OpenProjectFilter,
  type ProjectDto,
  type ProjectTreeNode,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { inBatches } from './inBatches';
import type { OpenProjectSource } from './OpenProjectSource';
import { projectsOf, type TreeNode } from './projectTree';

interface Numbers {
  open: number;
  overdue: number;
}

const OPEN: OpenProjectFilter = { field: 'status', operator: 'o' };
/** One day ago or earlier. */
const LATE: OpenProjectFilter = {
  field: 'dueDate',
  operator: '<t-',
  values: ['1'],
};

/** Adds what OpenProject knows to the project tree of an entity. */
export class ProjectTreeReader {
  constructor(
    private readonly source: OpenProjectSource,
    private readonly options: { maxProjectsPerQuery: number },
  ) {}

  async addNumbers(tree: TreeNode): Promise<ProjectTreeNode> {
    const projects = await this.source.getProjectsOf({
      projects: projectsOf(tree),
      ownProjects: [],
      isTree: true,
    });
    const numbers = await this.readNumbers(projects);
    const byIdentifier = new Map(
      projects.map(project => [project.identifier, project]),
    );
    return this.toDto(tree, byIdentifier, numbers).node;
  }

  /** The numbers of each project alone, by its id. */
  private async readNumbers(
    projects: ProjectDto[],
  ): Promise<Map<number, Numbers>> {
    const { maxProjectsPerQuery: size } = this.options;
    const batches = Array.from(
      { length: Math.ceil(projects.length / size) },
      (_, index) => projects.slice(index * size, (index + 1) * size),
    );
    const results = await inBatches(batches, 2, batch =>
      this.readBatch(batch.map(({ id }) => id)),
    );
    return new Map(results.flat());
  }

  private async readBatch(ids: number[]): Promise<[number, Numbers][]> {
    const count = async (...filters: OpenProjectFilter[]) => {
      const { groups } = await this.source.client.listWorkPackages({
        filters: [
          ...filters,
          { field: 'project', operator: '=', values: ids.map(String) },
        ],
        groupBy: 'project',
        includeSubprojects: false,
        pageSize: 0,
      });
      return new Map(
        groups?.map(group => [
          halLinkId(group._links.valueLink?.[0]),
          group.count,
        ]),
      );
    };
    const versionedIds = await Promise.all(
      ids.map(id => this.source.versionedId(id)),
    );
    return this.source.cached(
      `tree:${versionedIds.sort().join(',')}`,
      async () => {
        const [open, late] = await Promise.all([
          count(OPEN),
          count(OPEN, LATE),
        ]);
        return ids.map(id => [
          id,
          { open: open.get(id) ?? 0, overdue: late.get(id) ?? 0 },
        ]);
      },
    );
  }

  /** Adds up the numbers from the bottom to the top. */
  private toDto(
    { id, title, entityRef, project: identifier, children }: TreeNode,
    projects: Map<string, ProjectDto>,
    numbers: Map<number, Numbers>,
  ): { node: ProjectTreeNode; projectCount: number } {
    const project =
      identifier === undefined ? undefined : projects.get(identifier);
    const own = project && numbers.get(project.id);
    const parts = children
      .map(child => this.toDto(child, projects, numbers))
      // The account cannot see it, for example because it is archived.
      .filter(({ projectCount }) => projectCount > 0);
    const total = (name: keyof Numbers) =>
      parts.reduce((sum, { node }) => sum + node[name], own?.[name] ?? 0);
    const projectCount = parts.reduce(
      (sum, part) => sum + part.projectCount,
      project ? 1 : 0,
    );
    return {
      projectCount,
      node: {
        id,
        title: project?.name ?? title,
        entityRef,
        project,
        open: total('open'),
        overdue: total('overdue'),
        numbersOnly: projectCount > this.options.maxProjectsPerQuery,
        children: parts.map(({ node }) => node),
      },
    };
  }
}
