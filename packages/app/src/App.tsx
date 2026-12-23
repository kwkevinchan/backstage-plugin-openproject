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

import { Navigate, Route } from 'react-router-dom';
import { Grid } from '@material-ui/core';
import {
  CatalogEntityPage,
  CatalogIndexPage,
  EntityAboutCard,
  EntityLayout,
  EntitySwitch,
} from '@backstage/plugin-catalog';
import {
  ALL_RELATION_PAIRS,
  ALL_RELATIONS,
  catalogGraphApiRef,
  CatalogGraphPage,
  DefaultCatalogGraphApi,
  EntityCatalogGraphCard,
} from '@backstage/plugin-catalog-graph';
import { UserSettingsPage } from '@backstage/plugin-user-settings';
import {
  AlertDisplay,
  OAuthRequestDialog,
  SignInPage,
} from '@backstage/core-components';
import { createApp } from '@backstage/app-defaults';
import { AppRouter, FlatRoutes } from '@backstage/core-app-api';
import { configApiRef, createApiFactory } from '@backstage/core-plugin-api';
import {
  ScmIntegrationsApi,
  scmIntegrationsApiRef,
} from '@backstage/integration-react';
import {
  EntityOpenProjectContent,
  EntityOpenProjectOverviewCard,
  EntityOpenProjectSubprojectsCard,
  EntityOpenProjectTreeContent,
  EntityOpenProjectVersionsCard,
  hasOpenProjectSubprojects,
  isOpenProjectAvailable,
  isOpenProjectTreeAvailable,
  openProjectPlugin,
} from '@kwkevinchan/backstage-plugin-openproject';
import { Root } from './components/Root';

const app = createApp({
  plugins: [openProjectPlugin],
  apis: [
    // The about card of the entity page reads the source location with it.
    createApiFactory({
      api: scmIntegrationsApiRef,
      deps: { configApi: configApiRef },
      factory: ({ configApi }) => ScmIntegrationsApi.fromConfig(configApi),
    }),
    // The graph shows only relations that it knows.
    createApiFactory(
      catalogGraphApiRef,
      new DefaultCatalogGraphApi({
        knownRelations: [...ALL_RELATIONS, 'trackedIn', 'tracks'],
        knownRelationPairs: [...ALL_RELATION_PAIRS, ['trackedIn', 'tracks']],
        defaultRelationTypes: { exclude: [] },
      }),
    ),
  ],
  components: {
    SignInPage: props => <SignInPage {...props} providers={['guest']} />,
  },
});

const entityPage = (
  <EntityLayout>
    <EntityLayout.Route path="/" title="Overview">
      <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          <EntityAboutCard />
        </Grid>
        <Grid item xs={12} md={6}>
          <EntityCatalogGraphCard height={400} />
        </Grid>
        <EntitySwitch>
          <EntitySwitch.Case if={isOpenProjectAvailable}>
            <Grid item xs={12}>
              <EntityOpenProjectOverviewCard />
            </Grid>
            <Grid item xs={12} md={6}>
              <EntityOpenProjectVersionsCard />
            </Grid>
          </EntitySwitch.Case>
        </EntitySwitch>
        <EntitySwitch>
          <EntitySwitch.Case if={hasOpenProjectSubprojects}>
            <Grid item xs={12}>
              <EntityOpenProjectSubprojectsCard />
            </Grid>
          </EntitySwitch.Case>
        </EntitySwitch>
      </Grid>
    </EntityLayout.Route>
    <EntityLayout.Route
      path="/openproject"
      title="OpenProject"
      if={isOpenProjectAvailable}
    >
      <EntityOpenProjectContent />
    </EntityLayout.Route>
    <EntityLayout.Route
      path="/openproject-tree"
      title="Project tree"
      if={entity =>
        entity.kind === 'Group' || isOpenProjectTreeAvailable(entity)
      }
    >
      <EntityOpenProjectTreeContent />
    </EntityLayout.Route>
  </EntityLayout>
);

const routes = (
  <FlatRoutes>
    <Route path="/" element={<Navigate to="catalog" />} />
    <Route path="/catalog" element={<CatalogIndexPage />} />
    <Route
      path="/catalog/:namespace/:kind/:name"
      element={<CatalogEntityPage />}
    >
      {entityPage}
    </Route>
    <Route path="/catalog-graph" element={<CatalogGraphPage />} />
    <Route path="/settings" element={<UserSettingsPage />} />
  </FlatRoutes>
);

export default app.createRoot(
  <>
    <AlertDisplay />
    <OAuthRequestDialog />
    <AppRouter>
      <Root>{routes}</Root>
    </AppRouter>
  </>,
);
