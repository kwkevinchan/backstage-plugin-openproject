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
import { NotAllowedError, NotFoundError } from '@backstage/errors';
import type { JsonValue } from '@backstage/types';
import {
  OpenProjectApiError,
  type OpenProjectClient,
  type OpenProjectInstanceConfig,
  type ProjectDto,
  type StatusDto,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { toProjectDto, toStatusDto } from './dto';
import {
  ACCOUNT_REFUSED,
  NO_PERMISSION,
  OpenProjectUnavailableError,
  toUpstreamError,
  toWriteError,
  withCode,
} from './errors';
import type { EntityScope } from './scope';

/**
 * OpenProject as one account sees it, behind the cache: the bot, or the user
 * in `userRef`.
 *
 * It does not check who asks: callers get the scope from
 * `EntityScopeReader`, which does. An answer is kept for its account only.
 * What marks answers as out of date is the same for all accounts, so a change
 * by one of them, or a webhook, reaches the others.
 */
export class OpenProjectSource {
  readonly client: OpenProjectClient;
  readonly instance: OpenProjectInstanceConfig;
  private readonly cache: CacheService;
  readonly logger: LoggerService;
  /** The user whose account it is. Missing for the bot. */
  readonly userRef?: string;

  constructor(options: {
    client: OpenProjectClient;
    instance: OpenProjectInstanceConfig;
    cache: CacheService;
    logger: LoggerService;
    userRef?: string;
  }) {
    this.client = options.client;
    this.instance = options.instance;
    this.cache = options.cache;
    this.logger = options.logger;
    this.userRef = options.userRef;
  }

  /** The same OpenProject with the account of a user. */
  as(userRef: string, client: OpenProjectClient): OpenProjectSource {
    const { instance, cache, logger } = this;
    return new OpenProjectSource({ client, instance, cache, logger, userRef });
  }

  /**
   * Returns the cached value of a key, or loads and keeps it. An error of
   * `load` becomes the error for the caller.
   */
  async cached<T>(
    key: string,
    load: () => Promise<T>,
    notFound?: string,
  ): Promise<T> {
    const account = this.userRef ? `as:${this.userRef}` : 'bot';
    const fullKey = `${this.instance.name}:${account}:${key}`;
    const hit = await this.cache.get<JsonValue>(fullKey);
    if (hit !== undefined) return hit as T;

    let value: T;
    try {
      value = await load();
    } catch (error) {
      throw this.toReadError(error, notFound);
    }
    await this.cache.set(fullKey, value as JsonValue, {
      ttl: this.instance.cacheTtlMs,
    });
    return value;
  }

  /** The error for the caller when a request that reads fails. */
  toReadError(error: unknown, notFound?: string): Error {
    return toUpstreamError(error, {
      notFound,
      asUser: this.userRef !== undefined,
      logger: this.logger,
    });
  }

  /** The error for the caller when a request that changes something fails. */
  toWriteError(error: unknown): Error {
    return toWriteError(error, {
      asUser: this.userRef !== undefined,
      logger: this.logger,
    });
  }

  /** The error when the account may see nothing of what it asked for. */
  noPermissionError(): Error {
    return this.userRef === undefined
      ? new OpenProjectUnavailableError(ACCOUNT_REFUSED)
      : withCode(
          new NotAllowedError(NO_PERMISSION.message),
          NO_PERMISSION.code,
        );
  }

  /**
   * The id of a project with its version number, for the key of an answer
   * that depends on the project. Another version means another key.
   */
  async versionedId(projectId: number): Promise<string> {
    return this.versioned(`version:${projectId}`, projectId);
  }

  /** The same for what belongs to one work package. */
  async versionedWorkPackage(id: number): Promise<string> {
    return this.versioned(`wpVersion:${id}`, id);
  }

  /** The same for the projects themselves: which there are, and their names. */
  private async versionedProjects(name: string): Promise<string> {
    return this.versioned('projectsVersion', name);
  }

  private async versioned(key: string, name: string | number): Promise<string> {
    const version = await this.cache.get<number>(
      `${this.instance.name}:${key}`,
    );
    return `${name}@${version ?? 0}`;
  }

  private async setVersion(key: string): Promise<void> {
    // The time and not a counter: two changes at once must not end up with
    // the same number, nor a lost entry with one that was in use before.
    await this.cache.set(`${this.instance.name}:${key}`, Date.now());
  }

  /** Makes every answer that depends on the project out of date. */
  async markProjectChanged(projectId: number): Promise<void> {
    await this.setVersion(`version:${projectId}`);
  }

  /** Makes the name of the project out of date too. */
  async markProjectEdited(projectId: number): Promise<void> {
    await Promise.all([
      this.setVersion('projectsVersion'),
      this.markProjectChanged(projectId),
    ]);
  }

  /** Makes everything about the work package out of date, lists included. */
  async markWorkPackageChanged(id: number, projectId: number): Promise<void> {
    await Promise.all([
      this.markCommentsChanged(id),
      this.markProjectChanged(projectId),
    ]);
  }

  /** Makes the work package itself and its activity out of date. */
  async markCommentsChanged(id: number): Promise<void> {
    await this.setVersion(`wpVersion:${id}`);
  }

  async getProjects(identifiers: string[]): Promise<ProjectDto[]> {
    return Promise.all(identifiers.map(name => this.getProject(name)));
  }

  private async getProject(identifier: string): Promise<ProjectDto> {
    const notFound =
      this.userRef === undefined
        ? `OpenProject project '${identifier}' not found`
        : `OpenProject project '${identifier}' not found, or you have no access to it in OpenProject`;
    try {
      return await this.cached(
        await this.versionedProjects(`project:${identifier}`),
        async () => {
          const project = await this.client.getProject(identifier);
          // Only an administrator can still read an archived one, and no
          // list of work packages takes it.
          if (!project.active) throw new NotFoundError(notFound);
          return toProjectDto(this.instance.baseUrl, project);
        },
        notFound,
      );
    } catch (error) {
      if (this.userRef !== undefined && error instanceof NotFoundError) {
        throw withCode(error, 'project_not_accessible', {
          project: identifier,
        });
      }
      throw error;
    }
  }

  /**
   * The projects of a scope. The catalog can still have a subproject that is
   * gone from OpenProject, or that the account cannot see. It is left out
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

  /** The active projects that the account can see. */
  async getAllProjects(): Promise<ProjectDto[]> {
    return this.cached(await this.versionedProjects('projects'), async () => {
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

  /** An account sees only people that it shares a project with. */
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
