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

import { InputError, NotFoundError } from '@backstage/errors';
import {
  type FilterOptions,
  halLink,
  halLinkId,
  OpenProjectApiError,
  type OpenProjectFilter,
  type ProjectDto,
  type VersionProgress,
  type WorkPackagePage,
  type WorkPackageSummary,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { toPrincipalDto, toWorkPackageDto, workPackagesUrl } from './dto';
import {
  buildFilters,
  canFilterOverdue,
  readSavedQuery,
  type SavedQuery,
} from './filters';
import { ACCOUNT_REFUSED, OpenProjectUnavailableError } from './errors';
import { inBatches } from './inBatches';
import type { ListQuery, StatusFilter } from './listQuery';
import type { OpenProjectSource } from './OpenProjectSource';
import type { EntityScope } from './scope';

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name);

const uniqueById = <T extends { id: number }>(items: T[]): T[] => [
  ...new Map(items.map(item => [item.id, item])).values(),
];

/**
 * `null` where OpenProject refuses something of one project: the bot has no
 * right to it there, or the project does not use work packages.
 */
async function unlessRefused<T>(answer: Promise<T>): Promise<T | null> {
  try {
    return await answer;
  } catch (error) {
    if (error instanceof OpenProjectApiError && error.statusCode === 403) {
      return null;
    }
    throw error;
  }
}

/** Reads the lists of work packages. */
export class WorkPackageReader {
  constructor(
    private readonly source: OpenProjectSource,
    private readonly options: {
      /** A node of the project tree with more projects has no list. */
      maxProjectsPerQuery: number;
    },
  ) {}

  async getSummary(
    scope: EntityScope,
    query: ListQuery,
  ): Promise<WorkPackageSummary> {
    const { projects, statuses, saved } = await this.prepare(scope, query);
    const count = (filters: OpenProjectFilter[], groupBy?: string) =>
      this.source.client.listWorkPackages({
        filters,
        groupBy,
        includeSubprojects: false,
        pageSize: 0,
      });
    const filtersOf = (own: ListQuery) =>
      buildFilters({
        projectIds: projects.map(({ id }) => id),
        query: own,
        saved,
        statuses,
      });
    const all = filtersOf(query);
    const hasOverdue = canFilterOverdue(saved);
    const late = hasOverdue
      ? filtersOf({ ...query, overdue: true })
      : undefined;

    return this.source.cached(
      await this.listKey('summary', projects, scope, query),
      async () => {
        const [byStatus, overdue] = await Promise.all([
          all && count(all, 'status'),
          late && count(late),
        ]);

        const counts = new Map(
          byStatus?.groups?.map(group => [
            halLinkId(group._links.valueLink?.[0]),
            group.count,
          ]),
        );
        return {
          projects,
          statuses: statuses.flatMap(status => {
            const number = counts.get(status.id);
            return number ? [{ ...status, count: number }] : [];
          }),
          overdue: hasOverdue ? overdue?.total ?? 0 : undefined,
          total: byStatus?.total ?? 0,
        };
      },
    );
  }

  async listWorkPackages(
    scope: EntityScope,
    query: ListQuery,
  ): Promise<WorkPackagePage> {
    const { projects, statuses, saved } = await this.prepare(scope, query);
    const { baseUrl, pageSize: maxPageSize } = this.source.instance;
    const pageSize = Math.min(query.pageSize ?? 20, maxPageSize);
    // Without a saved query the list starts with the open ones.
    const status = query.status ?? (saved ? undefined : 'open');
    const filters = buildFilters({
      projectIds: projects.map(({ id }) => id),
      query: { ...query, status },
      saved,
      statuses,
    });

    return this.source.cached(
      await this.listKey('list', projects, scope, {
        ...query,
        status,
        pageSize,
      }),
      async () => {
        const page =
          filters &&
          (await this.source.client.listWorkPackages({
            filters,
            sortBy: saved?.sortBy.length
              ? saved.sortBy
              : [['updatedAt', 'desc']],
            includeSubprojects: false,
            offset: query.offset,
            pageSize,
          }));
        return {
          items: (page?._embedded.elements ?? []).map(item =>
            toWorkPackageDto(item, { baseUrl, projects, statuses }),
          ),
          total: page?.total ?? 0,
          offset: query.offset,
          pageSize,
          projectUrl: workPackagesUrl(baseUrl, projects),
        };
      },
    );
  }

  async getFilterOptions(
    scope: EntityScope,
    query: ListQuery,
  ): Promise<FilterOptions> {
    const [projects, statuses] = await Promise.all([
      this.getProjects(scope, query),
      this.source.getStatuses(),
    ]);
    const perProject = await this.readEach(projects, project =>
      this.getProjectOptions(project),
    );
    return {
      statuses,
      types: uniqueById(perProject.flatMap(({ types }) => types)),
      assignees: uniqueById(
        perProject.flatMap(({ assignees }) => assignees),
      ).sort(byName),
      versions: uniqueById(perProject.flatMap(({ versions }) => versions)).sort(
        byName,
      ),
    };
  }

  /** The versions that are not closed, with the numbers of the list. */
  async getVersions(
    scope: EntityScope,
    query: ListQuery,
  ): Promise<VersionProgress[]> {
    const { projects, statuses, saved } = await this.prepare(scope, query);
    const perProject = await this.readEach(projects, project =>
      this.getVersionsOf(project),
    );
    const versions = uniqueById(perProject.flat()).filter(
      ({ isClosed }) => !isClosed,
    );
    if (versions.length === 0) return [];

    const countByVersion = async (status: StatusFilter) => {
      const filters = buildFilters({
        projectIds: projects.map(({ id }) => id),
        query: { ...query, status },
        saved,
        statuses,
      });
      const page =
        filters &&
        (await this.source.client.listWorkPackages({
          filters,
          groupBy: 'version',
          includeSubprojects: false,
          pageSize: 0,
        }));
      return new Map(
        page?.groups?.map(group => [
          halLinkId(group._links.valueLink?.[0]),
          group.count,
        ]),
      );
    };
    return this.source.cached(
      await this.listKey('versions', projects, scope, query),
      async () => {
        const [open, closed] = await Promise.all([
          countByVersion('open'),
          countByVersion('closed'),
        ]);
        return versions.sort(byName).map(({ id, name, sharedBy }) => ({
          id,
          name,
          sharedBy,
          open: open.get(id) ?? 0,
          closed: closed.get(id) ?? 0,
          url: `${this.source.instance.baseUrl}/versions/${id}`,
        }));
      },
    );
  }

  /** The projects of the scope, or the one of them that the query names. */
  private async getProjects(
    scope: EntityScope,
    { project }: ListQuery,
  ): Promise<ProjectDto[]> {
    if (project === undefined) {
      const projects = await this.source.getProjectsOf(scope);
      const { maxProjectsPerQuery: max } = this.options;
      if (scope.isTree && projects.length > max) {
        throw new InputError(
          `This part of the tree has more than ${max} projects, which is too many for a list`,
        );
      }
      return projects;
    }
    if (!scope.projects.includes(project)) {
      throw new NotFoundError(
        `Project '${project}' does not belong to the entity`,
      );
    }
    return this.source.getProjects([project]);
  }

  /** What every list needs first. */
  private async prepare(scope: EntityScope, query: ListQuery) {
    const [projects, statuses, saved] = await Promise.all([
      this.getProjects(scope, query),
      this.source.getStatuses(),
      scope.queryId === undefined
        ? undefined
        : this.getSavedQuery(scope.queryId),
    ]);
    return { projects, statuses, saved };
  }

  private async getSavedQuery(id: number): Promise<SavedQuery> {
    return this.source.cached(
      `query:${id}`,
      async () => readSavedQuery(await this.source.client.getQuery(id)),
      `OpenProject query #${id} not found; it has to be public`,
    );
  }

  /**
   * Reads something of each project. The ones where OpenProject refuses it
   * are left out, unless it is all of them.
   */
  private async readEach<T>(
    projects: ProjectDto[],
    read: (project: ProjectDto) => Promise<T | null>,
  ): Promise<T[]> {
    // A few at a time, because a tree can have many projects.
    const results = await inBatches(projects, 5, read);
    const found = results.flatMap(result => (result === null ? [] : [result]));
    if (projects.length > 0 && found.length === 0) {
      const names = projects.map(({ identifier }) => identifier).join(', ');
      this.source.logger.error(
        `OpenProject shows the bot no work packages of ${names}; does its role allow it, and is the module turned on?`,
      );
      throw new OpenProjectUnavailableError(ACCOUNT_REFUSED);
    }
    return found;
  }

  private async getProjectOptions(
    project: ProjectDto,
  ): Promise<Omit<FilterOptions, 'statuses'> | null> {
    return this.source.cached(
      `options:${await this.source.versionedId(project.id)}`,
      async () => {
        const [types, assignees, versions] = await Promise.all([
          unlessRefused(this.source.client.listTypes(project.id)),
          unlessRefused(this.source.client.listAvailableAssignees(project.id)),
          this.getVersionsOf(project),
        ]);
        if (!types || !versions) return null;
        return {
          types: types.map(({ id, name }) => ({ id, name })),
          // Needs more than reading: the permission to add work packages.
          assignees: (assignees ?? []).map(toPrincipalDto),
          versions: versions.map(({ id, name, sharedBy }) => ({
            id,
            name,
            sharedBy,
          })),
        };
      },
    );
  }

  private async getVersionsOf(project: ProjectDto) {
    return this.source.cached(
      `project-versions:${await this.source.versionedId(project.id)}`,
      async () => {
        const versions = await unlessRefused(
          this.source.client.listVersions(project.id),
        );
        if (!versions) return null;
        return versions.map(version => {
          const definedBy = halLink(version, 'definingProject');
          return {
            id: version.id,
            name: version.name,
            isClosed: version.status === 'closed',
            sharedBy:
              halLinkId(definedBy) === project.id
                ? undefined
                : definedBy?.title,
          };
        });
      },
    );
  }

  /** The key of an answer changes with the version of each project in it. */
  private async listKey(
    kind: string,
    projects: ProjectDto[],
    scope: EntityScope,
    query: ListQuery,
  ): Promise<string> {
    const versionedIds = await Promise.all(
      projects.map(({ id }) => this.source.versionedId(id)),
    );
    const params = JSON.stringify(
      Object.entries(query)
        .filter(([, value]) => value !== undefined)
        .map(([name, value]) => [
          name,
          Array.isArray(value) ? [...value].sort((a, b) => a - b) : value,
        ])
        .sort(([a], [b]) => String(a).localeCompare(String(b))),
    );
    return [
      kind,
      versionedIds.sort().join(','),
      scope.queryId ?? '',
      params,
    ].join(':');
  }
}
