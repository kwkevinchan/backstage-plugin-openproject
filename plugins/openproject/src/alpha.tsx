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

/**
 * The plugin for the new frontend system.
 *
 * @packageDocumentation
 */

import {
  compatWrapper,
  convertLegacyRouteRef,
} from '@backstage/core-compat-api';
import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import { SearchFilterResultTypeBlueprint } from '@backstage/plugin-search-react/alpha';
import { RiTaskLine } from '@remixicon/react';
import { OpenProjectBackendClient, openProjectApiRef } from './api';
import { hasOpenProjectSubprojects } from './hasOpenProjectSubprojects';
import { isOpenProjectAvailable } from './isOpenProjectAvailable';
import { isOpenProjectTreeAvailable } from './isOpenProjectTreeAvailable';
import {
  catalogIndexRouteRef,
  entityContentRouteRef,
  entityTreeRouteRef,
} from './routes';

export { openProjectTranslationRef } from './translation';

const openProjectApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: openProjectApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: deps => new OpenProjectBackendClient(deps),
    }),
});

const overviewCard = EntityCardBlueprint.makeWithOverrides({
  name: 'overview',
  factory: (originalFactory, { apis }) =>
    originalFactory({
      filter: entity => isOpenProjectAvailable(entity, { apis }),
      loader: () =>
        import('./components/OverviewCard').then(m =>
          compatWrapper(<m.OverviewCard />),
        ),
    }),
});

const subprojectsCard = EntityCardBlueprint.make({
  name: 'subprojects',
  params: {
    filter: hasOpenProjectSubprojects,
    loader: () =>
      import('./components/SubprojectsCard').then(m =>
        compatWrapper(<m.SubprojectsCard />),
      ),
  },
});

const versionsCard = EntityCardBlueprint.makeWithOverrides({
  name: 'versions',
  factory: (originalFactory, { apis }) =>
    originalFactory({
      filter: entity => isOpenProjectAvailable(entity, { apis }),
      loader: () =>
        import('./components/VersionsCard').then(m =>
          compatWrapper(<m.VersionsCard />),
        ),
    }),
});

const treeContent = EntityContentBlueprint.makeWithOverrides({
  name: 'tree',
  factory: (originalFactory, { apis }) =>
    originalFactory({
      path: 'openproject-tree',
      title: 'Project tree',
      routeRef: convertLegacyRouteRef(entityTreeRouteRef),
      filter: entity => isOpenProjectTreeAvailable(entity, { apis }),
      loader: () =>
        import('./components/ProjectTreeContent').then(m =>
          compatWrapper(<m.ProjectTreeContent />),
        ),
    }),
});

const entityContent = EntityContentBlueprint.makeWithOverrides({
  factory: (originalFactory, { apis }) =>
    originalFactory({
      path: 'openproject',
      title: 'OpenProject',
      routeRef: convertLegacyRouteRef(entityContentRouteRef),
      filter: entity => isOpenProjectAvailable(entity, { apis }),
      loader: () =>
        import('./components/WorkPackagesContent').then(m =>
          compatWrapper(<m.WorkPackagesContent />),
        ),
    }),
});

const searchFilterResultType = SearchFilterResultTypeBlueprint.make({
  disabled: true,
  params: {
    value: 'openproject',
    name: 'OpenProject',
    icon: <RiTaskLine size={16} aria-hidden />,
  },
});

/**
 * Frontend plugin for OpenProject.
 *
 * @alpha
 */
export default createFrontendPlugin({
  pluginId: 'openproject',
  title: 'OpenProject',
  info: { packageJson: () => import('../package.json') },
  routes: {
    entityContent: convertLegacyRouteRef(entityContentRouteRef),
    entityTree: convertLegacyRouteRef(entityTreeRouteRef),
  },
  externalRoutes: {
    catalogIndex: convertLegacyRouteRef(catalogIndexRouteRef),
  },
  extensions: [
    openProjectApi,
    overviewCard,
    versionsCard,
    subprojectsCard,
    entityContent,
    treeContent,
    searchFilterResultType,
  ],
});
