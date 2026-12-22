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
  UpdateStatusResult,
  WorkPackageDetail,
  WorkPackagePage,
  WorkPackageSummary,
} from '@kwkevinchan/backstage-plugin-openproject-common';

/** Reads and changes OpenProject through the backend plugin. */
export interface OpenProjectApi {
  getSummary(
    entity: Entity,
    options?: { includeSubprojects?: boolean },
  ): Promise<WorkPackageSummary>;
  /** `query` has the parameters of the backend route. */
  listWorkPackages(
    entity: Entity,
    query: URLSearchParams,
  ): Promise<WorkPackagePage>;
  getWorkPackage(entity: Entity, id: number): Promise<WorkPackageDetail>;
  getActivities(entity: Entity, id: number): Promise<ActivityPage>;
  getFilterOptions(
    entity: Entity,
    options: {
      includeSubprojects: boolean;
      /** Only what this project of the entity has. */
      project?: string;
    },
  ): Promise<FilterOptions>;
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
}

/** Reference of the {@link OpenProjectApi}. */
export const openProjectApiRef = createApiRef<OpenProjectApi>({
  id: 'plugin.openproject.api',
});

const entityPath = ({ kind, namespace, name }: CompoundEntityRef): string =>
  ['entity', kind, namespace, name].map(encodeURIComponent).join('/');

/** The backend says what is wrong, and the status code says little. */
async function readError(response: Response): Promise<ResponseError> {
  const isJson = response.headers.get('content-type')?.includes('json');
  const error = await ResponseError.fromResponse(
    response as Parameters<typeof ResponseError.fromResponse>[0],
  );
  if (isJson && error.cause.message) error.message = error.cause.message;
  return error;
}

/** The {@link OpenProjectApi} on the routes of the backend plugin. */
export class OpenProjectBackendClient implements OpenProjectApi {
  constructor(
    private readonly options: {
      discoveryApi: DiscoveryApi;
      fetchApi: FetchApi;
    },
  ) {}

  async getSummary(
    entity: Entity,
    options: { includeSubprojects?: boolean } = {},
  ): Promise<WorkPackageSummary> {
    return this.request(
      entity,
      options.includeSubprojects
        ? 'summary?includeSubprojects=true'
        : 'summary',
    );
  }

  async listWorkPackages(
    entity: Entity,
    query: URLSearchParams,
  ): Promise<WorkPackagePage> {
    return this.request(entity, `work-packages?${query}`);
  }

  async getWorkPackage(entity: Entity, id: number): Promise<WorkPackageDetail> {
    return this.request(entity, `work-packages/${id}`);
  }

  async getActivities(entity: Entity, id: number): Promise<ActivityPage> {
    return this.request(entity, `work-packages/${id}/activities`);
  }

  async getFilterOptions(
    entity: Entity,
    options: { includeSubprojects: boolean; project?: string },
  ): Promise<FilterOptions> {
    const query = new URLSearchParams({
      includeSubprojects: String(options.includeSubprojects),
      ...(options.project !== undefined && { project: options.project }),
    });
    return this.request(entity, `filter-options?${query}`);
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

  private async request<T>(
    entity: Entity,
    path: string,
    method: 'GET' | 'POST' | 'PATCH' = 'GET',
    body?: object,
  ): Promise<T> {
    const baseUrl = await this.options.discoveryApi.getBaseUrl('openproject');
    const response = await this.options.fetchApi.fetch(
      `${baseUrl}/${entityPath(getCompoundEntityRef(entity))}/${path}`,
      {
        method,
        ...(body && {
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      },
    );
    if (!response.ok) throw await readError(response);
    return response.json();
  }
}
