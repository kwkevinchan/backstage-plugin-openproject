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

import type { ComponentType } from 'react';
import { useLocation } from 'react-router-dom';
import type { Entity } from '@backstage/catalog-model';
import { configApiRef } from '@backstage/core-plugin-api';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import {
  MockConfigApi,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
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
  WorkPackageDto,
  WorkPackagePage,
  WorkPackageSummary,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { openProjectApiRef, type ProjectScope } from '../api';
import { entityContentRouteRef } from '../routes';

export const project = {
  id: 37,
  identifier: 'payment-api',
  name: 'Payment API',
  url: 'https://op.example.com/projects/payment-api',
};

export const summary: WorkPackageSummary = {
  projects: [project],
  statuses: [
    { id: 1, name: 'New', isClosed: false, color: '#1098AD', count: 9 },
    { id: 7, name: 'In progress', isClosed: false, count: 2 },
    { id: 12, name: 'Closed', isClosed: true, count: 3 },
    { id: 14, name: 'Rejected', isClosed: true, count: 1 },
  ],
  overdue: 4,
  total: 15,
};

export const options: FilterOptions = {
  statuses: summary.statuses,
  types: [
    { id: 1, name: 'Task' },
    { id: 7, name: 'Bug' },
  ],
  assignees: [
    { kind: 'user', id: 6, name: 'Dana Miller' },
    { kind: 'group', id: 8, name: 'Platform team' },
  ],
  versions: [
    { id: 18, name: '1.4' },
    { id: 17, name: '2.0', sharedBy: 'Payments' },
  ],
};

export const workPackage = (
  change: Partial<WorkPackageDto> = {},
): WorkPackageDto => ({
  id: 92,
  subject: 'Add the refund endpoint',
  project,
  type: 'Feature',
  status: { name: 'In progress', isClosed: false, color: '#CC5DE8' },
  updatedAt: '2026-12-02T00:00:00Z',
  url: 'https://op.example.com/work_packages/92',
  ...change,
});

export const detail = (
  change: Partial<WorkPackageDetail> = {},
): WorkPackageDetail => ({
  ...workPackage(),
  descriptionHtml: '<p>Pays the money back.</p>',
  children: [],
  relations: [],
  ...change,
});

export const pageOf = (
  items: WorkPackageDto[],
  change: Partial<WorkPackagePage> = {},
): WorkPackagePage => ({
  items,
  total: items.length,
  offset: 1,
  pageSize: 20,
  projectUrl: 'https://op.example.com/projects/payment-api/work_packages',
  ...change,
});

export const createApi = () => ({
  getSummary: jest.fn(
    async (_entity: Entity, _scope?: ProjectScope) => summary,
  ),
  listWorkPackages: jest.fn(async (_entity: Entity, _query: URLSearchParams) =>
    pageOf([workPackage()]),
  ),
  getWorkPackage: jest.fn(
    async (_entity: Entity, id: number, _scope?: ProjectScope) =>
      detail({ id, url: `https://op.example.com/work_packages/${id}` }),
  ),
  getActivities: jest.fn(
    async (
      _entity: Entity,
      _id: number,
      _scope?: ProjectScope,
    ): Promise<ActivityPage> => ({
      items: [],
      total: 0,
    }),
  ),
  getFilterOptions: jest.fn(
    async (_entity: Entity, _scope: ProjectScope) => options,
  ),
  getVersions: jest.fn(
    async (_entity: Entity): Promise<VersionProgress[]> => [],
  ),
  getProjectTree: jest.fn(async (_entity: Entity): Promise<ProjectTreeNode> => {
    throw new Error('No tree in this test');
  }),
  createWorkPackage: jest.fn(
    async (
      _entity: Entity,
      _request: CreateWorkPackageRequest,
    ): Promise<CreateWorkPackageResult> => ({
      id: 101,
      url: 'https://op.example.com/work_packages/101',
      responsibleSet: true,
    }),
  ),
  addComment: jest.fn(
    async (
      _entity: Entity,
      _id: number,
      _comment: string,
    ): Promise<AddCommentResult> => ({
      activityId: 1,
      url: 'https://op.example.com/work_packages/92/activity',
    }),
  ),
  updateStatus: jest.fn(
    async (
      _entity: Entity,
      id: number,
      status: string,
    ): Promise<UpdateStatusResult> => ({ id, status }),
  ),
  getUserAuthStatus: jest.fn(
    async (): Promise<UserAuthStatus> => ({ status: 'not_connected' }),
  ),
  startUserAuth: jest.fn(async (_returnTo?: string) => ({
    url: 'https://op.example.com/oauth/authorize',
    backendOrigin: 'http://localhost:7007',
  })),
  disconnectUser: jest.fn(async () => {}),
});

function Address() {
  const { pathname, search } = useLocation();
  return <div data-testid="address">{pathname + search}</div>;
}

/** Renders a component on the page of an entity. */
export async function renderOnEntity(
  Component: ComponentType,
  api: ReturnType<typeof createApi>,
  setup: {
    annotations?: Record<string, string>;
    address?: string;
    write?: boolean;
  } = {},
) {
  const entity: Entity = {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: {
      name: 'payment-api',
      annotations: setup.annotations ?? {
        'openproject.org/project': 'payment-api',
      },
    },
  };
  return renderInTestApp(
    <TestApiProvider
      apis={[
        [openProjectApiRef, api],
        [
          configApiRef,
          new MockConfigApi({
            openproject: { write: { enabled: setup.write ?? false } },
          }),
        ],
      ]}
    >
      <EntityProvider entity={entity}>
        <Component />
        <Address />
      </EntityProvider>
    </TestApiProvider>,
    {
      mountedRoutes: { '/openproject': entityContentRouteRef },
      routeEntries: [setup.address ?? '/'],
    },
  );
}
