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
  type CompoundEntityRef,
  type Entity,
  getCompoundEntityRef,
} from '@backstage/catalog-model';
import {
  createApiRef,
  type DiscoveryApi,
  type FetchApi,
} from '@backstage/core-plugin-api';
import { ResponseError } from '@backstage/errors';
import type {
  ActivityPage,
  AddCommentResult,
  CreateWorkPackageRequest,
  CreateWorkPackageResult,
  FilterOptions,
  ProjectTreeNode,
  UpdateStatusResult,
  UserAuthStatus,
  VersionProgress,
  WorkPackageDetail,
  WorkPackagePage,
  WorkPackageSummary,
} from '@kwkevinchan/backstage-plugin-openproject-common';

/**
 * The projects to look at. Without anything, those in the annotation of the
 * entity.
 */
export interface ProjectScope {
  /** With the projects below. */
  includeSubprojects?: boolean;
  /** Everything in the project tree of the entity. */
  tree?: boolean;
  /** Only this node of the tree and what is below. */
  node?: string;
  /** Only this one of the projects. */
  project?: string;
}

/** Reads and changes OpenProject through the backend plugin. */
export interface OpenProjectApi {
  getSummary(entity: Entity, scope?: ProjectScope): Promise<WorkPackageSummary>;
  /** `query` has the parameters of the backend route. */
  listWorkPackages(
    entity: Entity,
    query: URLSearchParams,
  ): Promise<WorkPackagePage>;
  getWorkPackage(
    entity: Entity,
    id: number,
    scope?: ProjectScope,
  ): Promise<WorkPackageDetail>;
  getActivities(
    entity: Entity,
    id: number,
    scope?: ProjectScope,
  ): Promise<ActivityPage>;
  getFilterOptions(entity: Entity, scope: ProjectScope): Promise<FilterOptions>;
  getVersions(entity: Entity): Promise<VersionProgress[]>;
  getProjectTree(entity: Entity): Promise<ProjectTreeNode>;
  createWorkPackage(
    entity: Entity,
    request: CreateWorkPackageRequest,
  ): Promise<CreateWorkPackageResult>;
  addComment(
    entity: Entity,
    id: number,
    comment: string,
  ): Promise<AddCommentResult>;
  /** `status` is the name of one of the allowed statuses. */
  updateStatus(
    entity: Entity,
    id: number,
    status: string,
  ): Promise<UpdateStatusResult>;

  /** The next ones are only for `identity: user`. */
  getUserAuthStatus(): Promise<UserAuthStatus>;
  /**
   * Starts to connect the account of the user. `returnTo` is the page to come
   * back to; without it, the browser uses a popup.
   */
  startUserAuth(returnTo?: string): Promise<{
    /** Where the user allows Backstage to act for them. */
    url: string;
    /** Origin of the message that the popup posts. */
    backendOrigin: string;
  }>;
  disconnectUser(): Promise<void>;
  /**
   * Called with the code of the error when a request fails because the user
   * has to connect again.
   */
  onAuthorizationLost?: (code: string) => void;
}

/** Reference of the {@link OpenProjectApi}. */
export const openProjectApiRef = createApiRef<OpenProjectApi>({
  id: 'plugin.openproject.api',
});

/** The scope as parameters of the routes; the default is left out. */
export const toQuery = (scope: ProjectScope): URLSearchParams =>
  new URLSearchParams(
    Object.entries(scope).flatMap(([name, value]) =>
      value ? [[name, String(value)]] : [],
    ),
  );

const entityPath = ({ kind, namespace, name }: CompoundEntityRef): string =>
  ['entity', kind, namespace, name].map(encodeURIComponent).join('/');

const asJson = (method: string, body: object): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

/** The backend says what is wrong, and the status code says little. */
async function readError(response: Response): Promise<ResponseError> {
  const isJson = response.headers.get('content-type')?.includes('json');
  const error = await ResponseError.fromResponse(
    response as Parameters<typeof ResponseError.fromResponse>[0],
  );
  if (isJson && error.cause.message) error.message = error.cause.message;
  return error;
}

const AUTHORIZATION_LOST = ['not_connected', 'authorization_expired'];

/** The {@link OpenProjectApi} on the routes of the backend plugin. */
export class OpenProjectBackendClient implements OpenProjectApi {
  onAuthorizationLost?: (code: string) => void;

  constructor(
    private readonly options: {
      discoveryApi: DiscoveryApi;
      fetchApi: FetchApi;
    },
  ) {}

  async getSummary(
    entity: Entity,
    scope: ProjectScope = {},
  ): Promise<WorkPackageSummary> {
    return this.request(entity, `summary?${toQuery(scope)}`);
  }

  async listWorkPackages(
    entity: Entity,
    query: URLSearchParams,
  ): Promise<WorkPackagePage> {
    return this.request(entity, `work-packages?${query}`);
  }

  async getWorkPackage(
    entity: Entity,
    id: number,
    scope: ProjectScope = {},
  ): Promise<WorkPackageDetail> {
    return this.request(entity, `work-packages/${id}?${toQuery(scope)}`);
  }

  async getActivities(
    entity: Entity,
    id: number,
    scope: ProjectScope = {},
  ): Promise<ActivityPage> {
    return this.request(
      entity,
      `work-packages/${id}/activities?${toQuery(scope)}`,
    );
  }

  async getFilterOptions(
    entity: Entity,
    scope: ProjectScope,
  ): Promise<FilterOptions> {
    return this.request(entity, `filter-options?${toQuery(scope)}`);
  }

  async getVersions(entity: Entity): Promise<VersionProgress[]> {
    return this.request(entity, 'versions');
  }

  async getProjectTree(entity: Entity): Promise<ProjectTreeNode> {
    return this.request(entity, 'tree');
  }

  async createWorkPackage(
    entity: Entity,
    request: CreateWorkPackageRequest,
  ): Promise<CreateWorkPackageResult> {
    return this.request(entity, 'work-packages', 'POST', request);
  }

  async addComment(
    entity: Entity,
    id: number,
    comment: string,
  ): Promise<AddCommentResult> {
    return this.request(entity, `work-packages/${id}/comments`, 'POST', {
      comment,
    });
  }

  async updateStatus(
    entity: Entity,
    id: number,
    status: string,
  ): Promise<UpdateStatusResult> {
    return this.request(entity, `work-packages/${id}/status`, 'PATCH', {
      status,
    });
  }

  async getUserAuthStatus(): Promise<UserAuthStatus> {
    return (await this.send('auth/status')).json();
  }

  async startUserAuth(
    returnTo?: string,
  ): Promise<{ url: string; backendOrigin: string }> {
    const baseUrl = await this.options.discoveryApi.getBaseUrl('openproject');
    const response = await this.send('auth/start', {
      ...asJson('POST', { returnTo }),
      // For the cookie that the way back from OpenProject needs.
      credentials: 'include',
    });
    return {
      ...(await response.json()),
      backendOrigin: new URL(baseUrl, window.location.href).origin,
    };
  }

  async disconnectUser(): Promise<void> {
    await this.send('auth', { method: 'DELETE' });
  }

  private async request<T>(
    entity: Entity,
    path: string,
    method: 'GET' | 'POST' | 'PATCH' = 'GET',
    body?: object,
  ): Promise<T> {
    const response = await this.send(
      `${entityPath(getCompoundEntityRef(entity))}/${path}`,
      body ? asJson(method, body) : { method },
    );
    return response.json();
  }

  private async send(path: string, init?: RequestInit): Promise<Response> {
    const baseUrl = await this.options.discoveryApi.getBaseUrl('openproject');
    const response = await this.options.fetchApi.fetch(
      `${baseUrl}/${path}`,
      init,
    );
    if (!response.ok) {
      const error = await readError(response);
      const { code = '' } = error.cause as { code?: string };
      if (AUTHORIZATION_LOST.includes(code)) this.onAuthorizationLost?.(code);
      throw error;
    }
    return response;
  }
}
