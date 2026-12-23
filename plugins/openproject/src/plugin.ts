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
  createApiFactory,
  createComponentExtension,
  createPlugin,
  createRoutableExtension,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';
import { OpenProjectBackendClient, openProjectApiRef } from './api';
import {
  catalogIndexRouteRef,
  entityContentRouteRef,
  entityTreeRouteRef,
} from './routes';

/**
 * Frontend plugin for OpenProject.
 *
 * @public
 */
export const openProjectPlugin = createPlugin({
  id: 'openproject',
  apis: [
    createApiFactory({
      api: openProjectApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: deps => new OpenProjectBackendClient(deps),
    }),
  ],
  routes: {
    entityContent: entityContentRouteRef,
    entityTree: entityTreeRouteRef,
  },
  externalRoutes: { catalogIndex: catalogIndexRouteRef },
});

/**
 * Card for the overview of an entity: how many work packages there are by
 * status. Its numbers lead to {@link EntityOpenProjectContent}, so mount
 * that one too.
 *
 * @public
 */
export const EntityOpenProjectOverviewCard: () => JSX.Element =
  openProjectPlugin.provide(
    createComponentExtension({
      name: 'EntityOpenProjectOverviewCard',
      component: {
        lazy: () =>
          import('./components/OverviewCard').then(m => m.OverviewCard),
      },
    }),
  );

/**
 * Tab of an entity with its work packages. Mount it on `/openproject`.
 *
 * @public
 */
export const EntityOpenProjectContent: () => JSX.Element =
  openProjectPlugin.provide(
    createRoutableExtension({
      name: 'EntityOpenProjectContent',
      component: () =>
        import('./components/WorkPackagesContent').then(
          m => m.WorkPackagesContent,
        ),
      mountPoint: entityContentRouteRef,
    }),
  );

/**
 * Card with the subprojects of an OpenProject project in the catalog and
 * their numbers of work packages, for the overview of a Resource.
 *
 * @public
 */
export const EntityOpenProjectSubprojectsCard: () => JSX.Element | null =
  openProjectPlugin.provide(
    createComponentExtension({
      name: 'EntityOpenProjectSubprojectsCard',
      component: {
        lazy: () =>
          import('./components/SubprojectsCard').then(m => m.SubprojectsCard),
      },
    }),
  );

/**
 * Tab of an entity with the projects of everything it leads to, and their
 * work packages. Mount it on `/openproject-tree`.
 *
 * @public
 */
export const EntityOpenProjectTreeContent: () => JSX.Element =
  openProjectPlugin.provide(
    createRoutableExtension({
      name: 'EntityOpenProjectTreeContent',
      component: () =>
        import('./components/ProjectTreeContent').then(
          m => m.ProjectTreeContent,
        ),
      mountPoint: entityTreeRouteRef,
    }),
  );

/**
 * Card for the overview of an entity: how far the open versions are.
 *
 * @public
 */
export const EntityOpenProjectVersionsCard: () => JSX.Element =
  openProjectPlugin.provide(
    createComponentExtension({
      name: 'EntityOpenProjectVersionsCard',
      component: {
        lazy: () =>
          import('./components/VersionsCard').then(m => m.VersionsCard),
      },
    }),
  );
