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
  FilterOptions,
  WorkPackageDetail,
  WorkPackagePage,
  WorkPackageSummary,
} from '@kwkevinchan/backstage-plugin-openproject-common';

/** Reads OpenProject through the backend plugin. */
export interface OpenProjectApi {
  getSummary(entity: Entity): Promise<WorkPackageSummary>;
  /** `query` has the parameters of the backend route. */
  listWorkPackages(
    entity: Entity,
    query: URLSearchParams,
  ): Promise<WorkPackagePage>;
  getWorkPackage(entity: Entity, id: number): Promise<WorkPackageDetail>;
  getActivities(entity: Entity, id: number): Promise<ActivityPage>;
  getFilterOptions(
    entity: Entity,
    options: { includeSubprojects: boolean },
  ): Promise<FilterOptions>;
}

/** Reference of the {@link OpenProjectApi}. */
export const openProjectApiRef = createApiRef<OpenProjectApi>({
  id: 'plugin.openproject.api',
});

const entityPath = ({ kind, namespace, name }: CompoundEntityRef): string =>
  ['entity', kind, namespace, name].map(encodeURIComponent).join('/');

/** The {@link OpenProjectApi} on the routes of the backend plugin. */
export class OpenProjectBackendClient implements OpenProjectApi {
  constructor(
    private readonly options: {
      discoveryApi: DiscoveryApi;
      fetchApi: FetchApi;
    },
  ) {}

  async getSummary(entity: Entity): Promise<WorkPackageSummary> {
    return this.get(entity, 'summary');
  }

  async listWorkPackages(
    entity: Entity,
    query: URLSearchParams,
  ): Promise<WorkPackagePage> {
    return this.get(entity, `work-packages?${query}`);
  }

  async getWorkPackage(entity: Entity, id: number): Promise<WorkPackageDetail> {
    return this.get(entity, `work-packages/${id}`);
  }

  async getActivities(entity: Entity, id: number): Promise<ActivityPage> {
    return this.get(entity, `work-packages/${id}/activities`);
  }

  async getFilterOptions(
    entity: Entity,
    options: { includeSubprojects: boolean },
  ): Promise<FilterOptions> {
    return this.get(
      entity,
      `filter-options?includeSubprojects=${options.includeSubprojects}`,
    );
  }

  private async get<T>(entity: Entity, path: string): Promise<T> {
    const baseUrl = await this.options.discoveryApi.getBaseUrl('openproject');
    const response = await this.options.fetchApi.fetch(
      `${baseUrl}/${entityPath(getCompoundEntityRef(entity))}/${path}`,
    );
    if (!response.ok) throw await ResponseError.fromResponse(response);
    return response.json();
  }
}
