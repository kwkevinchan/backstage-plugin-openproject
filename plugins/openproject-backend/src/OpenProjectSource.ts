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
  OpenProjectApiError,
  type OpenProjectClient,
  type OpenProjectInstanceConfig,
  type ProjectDto,
  type StatusDto,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { toProjectDto, toStatusDto } from './dto';
import { toUpstreamError } from './errors';
import type { EntityScope } from './scope';

/**
 * OpenProject as the bot account sees it, behind the cache.
 *
 * It does not check who asks: callers get the scope from
 * `EntityScopeReader`, which does. The answers are the same for every user,
 * so the cache keys name no user.
 */
export class OpenProjectSource {
  readonly client: OpenProjectClient;
  readonly instance: OpenProjectInstanceConfig;
  private readonly cache: CacheService;
  readonly logger: LoggerService;

  constructor(options: {
    client: OpenProjectClient;
    instance: OpenProjectInstanceConfig;
    cache: CacheService;
    logger: LoggerService;
  }) {
    this.client = options.client;
    this.instance = options.instance;
    this.cache = options.cache;
    this.logger = options.logger;
  }

  /**
   * Returns the cached value of a key, or loads and keeps it. An error of
   * `load` becomes the error for the caller.
   */
  async cached<T>(
    key: string,
    load: () => Promise<T>,
    notFound = 'Not found in OpenProject',
  ): Promise<T> {
    const fullKey = `${this.instance.name}:${key}`;
    const hit = await this.cache.get<JsonValue>(fullKey);
    if (hit !== undefined) return hit as T;

    let value: T;
    try {
      value = await load();
    } catch (error) {
      throw toUpstreamError(error, { notFound, logger: this.logger });
    }
    await this.cache.set(fullKey, value as JsonValue, {
      ttl: this.instance.cacheTtlMs,
    });
    return value;
  }

  /**
   * The id of a project with its version number, for the key of an answer
   * that depends on the project. Another version means another key.
   */
  async versionedId(projectId: number): Promise<string> {
    const version = await this.cache.get<number>(
      `${this.instance.name}:version:${projectId}`,
    );
    return `${projectId}@${version ?? 0}`;
  }

  /** Makes every answer that depends on the project out of date. */
  async markProjectChanged(projectId: number): Promise<void> {
    // The time and not a counter: two changes at once must not end up with
    // the same number, nor a lost entry with one that was in use before.
    await this.cache.set(
      `${this.instance.name}:version:${projectId}`,
      Date.now(),
    );
  }

  /** Makes the name of the project out of date too. */
  async markProjectEdited(project: {
    id: number;
    identifier: string;
  }): Promise<void> {
    await Promise.all([
      this.cache.delete(`${this.instance.name}:project:${project.identifier}`),
      this.cache.delete(`${this.instance.name}:projects`),
      this.markProjectChanged(project.id),
    ]);
  }

  /** Makes everything about the work package out of date, lists included. */
  async markWorkPackageChanged(id: number, projectId: number): Promise<void> {
    await Promise.all([
      this.cache.delete(`${this.instance.name}:detail:${id}`),
      this.markCommentsChanged(id),
      this.markProjectChanged(projectId),
    ]);
  }

  /** Makes the activity of the work package out of date. */
  async markCommentsChanged(id: number): Promise<void> {
    await Promise.all([
      this.cache.delete(`${this.instance.name}:activities:${id}`),
      this.cache.delete(`${this.instance.name}:comments:${id}`),
    ]);
  }

  async getProjects(identifiers: string[]): Promise<ProjectDto[]> {
    return Promise.all(
      identifiers.map(identifier => {
        const notFound = `OpenProject project '${identifier}' not found`;
        return this.cached(
          `project:${identifier}`,
          async () => {
            const project = await this.client.getProject(identifier);
            // Only an administrator can still read an archived one, and no
            // list of work packages takes it.
            if (!project.active) throw new NotFoundError(notFound);
            return toProjectDto(this.instance.baseUrl, project);
          },
          notFound,
        );
      }),
    );
  }

  /**
   * The projects of a scope. The catalog can still have a subproject that is
   * gone from OpenProject, or that the bot lost access to. It is left out
   * until the next import removes it; a project in the annotation of the
   * entity itself has to be there.
   *
   * The project tree can be long, and a request for each project too much, so
   * its projects come from the list of all.
   */
  async getProjectsOf(scope: EntityScope): Promise<ProjectDto[]> {
    if (scope.isTree) {
      const wanted = new Set(scope.projects);
      return (await this.getAllProjects()).filter(({ identifier }) =>
        wanted.has(identifier),
      );
    }
    const projects = await Promise.all(
      scope.projects.map(async identifier => {
        try {
          return await this.getProjects([identifier]);
        } catch (error) {
          const isOwn = scope.ownProjects.includes(identifier);
          if (!isOwn && error instanceof NotFoundError) return [];
          throw error;
        }
      }),
    );
    return projects.flat();
  }

  /** The active projects that the bot can see. */
  async getAllProjects(): Promise<ProjectDto[]> {
    return this.cached('projects', async () => {
      const projects: ProjectDto[] = [];
      for (let offset = 1; ; offset++) {
        const page = await this.client.listProjects({
          // An administrator sees the archived ones too.
          filters: [{ field: 'active', operator: '=', values: ['t'] }],
          sortBy: [['id', 'asc']],
          offset,
          pageSize: 100,
        });
        projects.push(
          ...page._embedded.elements.map(project =>
            toProjectDto(this.instance.baseUrl, project),
          ),
        );
        if (page.count === 0 || projects.length >= page.total) return projects;
      }
    });
  }

  async getStatuses(): Promise<StatusDto[]> {
    return this.cached('statuses', async () =>
      (await this.client.listStatuses()).map(toStatusDto),
    );
  }

  /** The bot sees only people that it shares a project with. */
  async getUserName(id: number): Promise<string | undefined> {
    const { name } = await this.cached<{ name?: string }>(
      `user:${id}`,
      async () => {
        try {
          return { name: (await this.client.getUser(id)).name };
        } catch (error) {
          if (
            error instanceof OpenProjectApiError &&
            error.statusCode === 404
          ) {
            return {};
          }
          throw error;
        }
      },
    );
    return name;
  }
}
