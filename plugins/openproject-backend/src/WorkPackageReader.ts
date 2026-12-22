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

import type {
  CacheService,
  LoggerService,
} from '@backstage/backend-plugin-api';
import { NotFoundError } from '@backstage/errors';
import type { JsonValue } from '@backstage/types';
import {
  type FilterOptions,
  halLink,
  halLinkId,
  type OpenProjectClient,
  type OpenProjectFilter,
  type OpenProjectInstanceConfig,
  type ProjectDto,
  type StatusDto,
  type WorkPackagePage,
  type WorkPackageSummary,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import {
  toPrincipalDto,
  toProjectDto,
  toStatusDto,
  toWorkPackageDto,
  workPackagesUrl,
} from './dto';
import { toUpstreamError } from './errors';
import {
  buildFilters,
  canFilterOverdue,
  readSavedQuery,
  type SavedQuery,
} from './filters';
import type { ListQuery } from './listQuery';
import type { EntityScope } from './scope';

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name);

const uniqueById = <T extends { id: number }>(items: T[]): T[] => [
  ...new Map(items.map(item => [item.id, item])).values(),
];

/**
 * Reads work packages with the bot account and keeps the answers in the
 * cache.
 *
 * It does not check who asks: callers get the scope from
 * `EntityScopeReader`, which does. The answers are the same for every user,
 * so the cache keys name no user.
 */
export class WorkPackageReader {
  private readonly client: OpenProjectClient;
  private readonly cache: CacheService;
  private readonly instance: OpenProjectInstanceConfig;
  private readonly logger: LoggerService;

  constructor(options: {
    client: OpenProjectClient;
    cache: CacheService;
    instance: OpenProjectInstanceConfig;
    logger: LoggerService;
  }) {
    this.client = options.client;
    this.cache = options.cache;
    this.instance = options.instance;
    this.logger = options.logger;
  }

  async getSummary(
    scope: EntityScope,
    query: ListQuery,
  ): Promise<WorkPackageSummary> {
    const { projects, statuses, saved } = await this.prepare(scope, query);
    const count = (filters: OpenProjectFilter[], groupBy?: string) =>
      this.client.listWorkPackages({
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

    return this.cached(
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
    const { baseUrl, pageSize: maxPageSize } = this.instance;
    const pageSize = Math.min(query.pageSize ?? 20, maxPageSize);
    // Without a saved query the list starts with the open ones.
    const status = query.status ?? (saved ? undefined : 'open');
    const filters = buildFilters({
      projectIds: projects.map(({ id }) => id),
      query: { ...query, status },
      saved,
      statuses,
    });

    return this.cached(
      await this.listKey('list', projects, scope, {
        ...query,
        status,
        pageSize,
      }),
      async () => {
        const page =
          filters &&
          (await this.client.listWorkPackages({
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

  async getFilterOptions(scope: EntityScope): Promise<FilterOptions> {
    const [projects, statuses] = await Promise.all([
      this.getProjects(scope.projects),
      this.getStatuses(),
    ]);
    const perProject = await Promise.all(
      projects.map(project => this.getProjectOptions(project)),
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

  /** What every list needs first. */
  private async prepare(scope: EntityScope, query: ListQuery) {
    if (query.project && !scope.projects.includes(query.project)) {
      throw new NotFoundError(
        `Project '${query.project}' does not belong to the entity`,
      );
    }
    const [projects, statuses, saved] = await Promise.all([
      this.getProjects(query.project ? [query.project] : scope.projects),
      this.getStatuses(),
      scope.queryId === undefined
        ? undefined
        : this.getSavedQuery(scope.queryId),
    ]);
    return { projects, statuses, saved };
  }

  private async getProjects(identifiers: string[]): Promise<ProjectDto[]> {
    return Promise.all(
      identifiers.map(identifier =>
        this.cached(
          `project:${this.instance.name}:${identifier}`,
          async () =>
            toProjectDto(
              this.instance.baseUrl,
              await this.client.getProject(identifier),
            ),
          `OpenProject project '${identifier}' not found`,
        ),
      ),
    );
  }

  private async getStatuses(): Promise<StatusDto[]> {
    return this.cached(`statuses:${this.instance.name}`, async () =>
      (await this.client.listStatuses()).map(toStatusDto),
    );
  }

  private async getSavedQuery(id: number): Promise<SavedQuery> {
    return this.cached(
      `query:${this.instance.name}:${id}`,
      async () => readSavedQuery(await this.client.getQuery(id)),
      `OpenProject query #${id} not found; it has to be public`,
    );
  }

  private async getProjectOptions(
    project: ProjectDto,
  ): Promise<Omit<FilterOptions, 'statuses'>> {
    return this.cached(
      `options:${await this.versionedId(project.id)}`,
      async () => {
        const [types, assignees, versions] = await Promise.all([
          this.client.listTypes(project.id),
          this.client.listAvailableAssignees(project.id),
          this.client.listVersions(project.id),
        ]);
        return {
          types: types.map(({ id, name }) => ({ id, name })),
          assignees: assignees.map(toPrincipalDto),
          versions: versions.map(version => {
            const definedBy = halLink(version, 'definingProject');
            return {
              id: version.id,
              name: version.name,
              sharedBy:
                halLinkId(definedBy) === project.id
                  ? undefined
                  : definedBy?.title,
            };
          }),
        };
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
      projects.map(({ id }) => this.versionedId(id)),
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

  private async versionedId(projectId: number): Promise<string> {
    const { name } = this.instance;
    const version = await this.cache.get<number>(
      `version:${name}:${projectId}`,
    );
    return `${name}/${projectId}@${version ?? 0}`;
  }

  private async cached<T>(
    key: string,
    load: () => Promise<T>,
    notFound = 'Not found in OpenProject',
  ): Promise<T> {
    const hit = await this.cache.get<JsonValue>(key);
    if (hit !== undefined) return hit as T;

    let value: T;
    try {
      value = await load();
    } catch (error) {
      throw toUpstreamError(error, { notFound, logger: this.logger });
    }
    await this.cache.set(key, value as JsonValue, {
      ttl: this.instance.cacheTtlMs,
    });
    return value;
  }
}
