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

import { OpenProjectApiError } from './errors';
import type {
  HalActivity,
  HalCollection,
  HalPrincipal,
  HalProject,
  HalQuery,
  HalRelation,
  HalStatus,
  HalType,
  HalVersion,
  HalWorkPackage,
  HalWorkPackageCollection,
} from './hal';

/**
 * One condition of the `filters` parameter. The keys and operators are those
 * of OpenProject, for example `{ field: 'status', operator: 'o' }`.
 *
 * @public
 */
export interface OpenProjectFilter {
  field: string;
  operator: string;
  values?: string[];
}

/**
 * Page and order of a list.
 *
 * @public
 */
export interface OpenProjectListOptions {
  filters?: OpenProjectFilter[];
  sortBy?: [field: string, direction: 'asc' | 'desc'][];
  /** Page number, starts at 1. */
  offset?: number;
  pageSize?: number;
}

/**
 * Options of {@link OpenProjectClient.listWorkPackages}.
 *
 * @public
 */
export interface OpenProjectWorkPackageListOptions
  extends OpenProjectListOptions {
  /** Limits the list to one project, by id or identifier. */
  workspace?: string | number;
  /**
   * Lists the work packages of subprojects too. Always sent, because the
   * default is a setting of the server.
   */
  includeSubprojects: boolean;
  /** Adds the number of work packages for each value of a field. */
  groupBy?: string;
}

/**
 * Options of {@link OpenProjectClient}.
 *
 * @public
 */
export interface OpenProjectClientOptions {
  baseUrl: string;
  /** API token of an OpenProject account. */
  token: string;
  /** Defaults to the global `fetch`. */
  fetch?: typeof fetch;
  /** Defaults to 30 seconds. */
  timeoutMs?: number;
}

const encodeFilters = (filters: OpenProjectFilter[]): string =>
  JSON.stringify(
    filters.map(({ field, operator, values }) => ({
      [field]: { operator, values: values ?? [] },
    })),
  );

/**
 * Client of the OpenProject API v3. For Node.js; the token never belongs in
 * a browser.
 *
 * Resources of a project are read from `/api/v3/workspaces/{id}`; the same
 * paths under `/api/v3/projects/{id}` are deprecated in OpenProject 17.
 *
 * @public
 */
export class OpenProjectClient {
  private readonly baseUrl: string;
  private readonly authorization: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: OpenProjectClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    // OpenProject takes an API token as the password of the user `apikey`.
    this.authorization = `Basic ${btoa(`apikey:${options.token}`)}`;
    this.fetchImpl = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 30_000;
  }

  /** Reads one project by id or identifier. */
  async getProject(project: string | number): Promise<HalProject> {
    return this.get(`/workspaces/${encodeURIComponent(project)}`);
  }

  /** Reads one page of the projects that the token can see. */
  async listProjects(
    options: OpenProjectListOptions = {},
  ): Promise<HalCollection<HalProject>> {
    return this.get('/projects', this.listParams(options));
  }

  /** Reads one page of work packages. */
  async listWorkPackages(
    options: OpenProjectWorkPackageListOptions,
  ): Promise<HalWorkPackageCollection> {
    const params = this.listParams(options);
    params.set('includeSubprojects', String(options.includeSubprojects));
    if (options.groupBy) params.set('groupBy', options.groupBy);
    const path =
      options.workspace === undefined
        ? '/work_packages'
        : `/workspaces/${encodeURIComponent(options.workspace)}/work_packages`;
    return this.get(path, params);
  }

  /** Reads one work package. */
  async getWorkPackage(id: number): Promise<HalWorkPackage> {
    return this.get(`/work_packages/${id}`);
  }

  /** Reads the history of a work package, oldest first. */
  async listActivities(workPackageId: number): Promise<HalActivity[]> {
    return this.elements(`/work_packages/${workPackageId}/activities`);
  }

  /** Reads the relations from and to a work package. */
  async listRelations(workPackageId: number): Promise<HalRelation[]> {
    const page = await this.get<HalCollection<HalRelation>>(
      '/relations',
      this.listParams({
        filters: [
          {
            field: 'involved',
            operator: '=',
            values: [String(workPackageId)],
          },
        ],
        pageSize: 100,
      }),
    );
    return page._embedded.elements;
  }

  /** Reads a user. One that the token cannot see gives a 404. */
  async getUser(id: number): Promise<HalPrincipal> {
    return this.get(`/users/${id}`);
  }

  /** Reads a saved query, without its results. */
  async getQuery(id: number): Promise<HalQuery> {
    return this.get(`/queries/${id}`, new URLSearchParams({ pageSize: '0' }));
  }

  /** Reads all statuses, in their order. They are the same for all projects. */
  async listStatuses(): Promise<HalStatus[]> {
    return this.elements('/statuses');
  }

  /** Reads the types that a project uses. */
  async listTypes(workspace: string | number): Promise<HalType[]> {
    return this.elements(`/workspaces/${encodeURIComponent(workspace)}/types`);
  }

  /** Reads the versions a project can use, shared ones of other projects too. */
  async listVersions(workspace: string | number): Promise<HalVersion[]> {
    return this.elements(
      `/workspaces/${encodeURIComponent(workspace)}/versions`,
    );
  }

  /** Reads the users and groups that can be responsible for work packages. */
  async listAvailableAssignees(
    workspace: string | number,
  ): Promise<HalPrincipal[]> {
    return this.elements(
      `/workspaces/${encodeURIComponent(workspace)}/available_assignees`,
    );
  }

  /** The elements of a collection that OpenProject does not page. */
  private async elements<T>(path: string): Promise<T[]> {
    return (await this.get<HalCollection<T>>(path))._embedded.elements;
  }

  private listParams(options: OpenProjectListOptions): URLSearchParams {
    const params = new URLSearchParams();
    if (options.filters) params.set('filters', encodeFilters(options.filters));
    if (options.sortBy) params.set('sortBy', JSON.stringify(options.sortBy));
    if (options.offset) params.set('offset', String(options.offset));
    // 0 is a real page size: only the total, without the elements.
    if (options.pageSize !== undefined) {
      params.set('pageSize', String(options.pageSize));
    }
    return params;
  }

  private async get<T>(path: string, params?: URLSearchParams): Promise<T> {
    const query = params?.size ? `?${params}` : '';
    const response = await this.fetchImpl(
      `${this.baseUrl}/api/v3${path}${query}`,
      {
        headers: {
          accept: 'application/hal+json',
          authorization: this.authorization,
        },
        // A redirect goes to the login page or to another host; following it
        // would only hide a wrong baseUrl.
        redirect: 'manual',
        signal: AbortSignal.timeout(this.timeoutMs),
      },
    );
    if (!response.ok) throw await this.toError(path, response);
    return (await response.json()) as T;
  }

  private async toError(
    path: string,
    response: Response,
  ): Promise<OpenProjectApiError> {
    let body: { message?: unknown; errorIdentifier?: unknown } = {};
    try {
      body = (await response.json()) ?? {};
    } catch {
      // A proxy in front of OpenProject answers with HTML.
    }
    const reason =
      typeof body.message === 'string' ? body.message : response.statusText;
    return new OpenProjectApiError(
      `OpenProject answered ${response.status} to ${path}: ${reason}`,
      response.status,
      typeof body.errorIdentifier === 'string'
        ? body.errorIdentifier
        : undefined,
    );
  }
}
