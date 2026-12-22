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
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  OpenProjectClient,
  readOpenProjectConfig,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { OpenProjectSource } from './OpenProjectSource';
import { createRouter } from './router';
import { EntityScopeReader } from './scope';
import { WorkPackageDetailReader } from './WorkPackageDetailReader';
import { WorkPackageReader } from './WorkPackageReader';

/**
 * Backend plugin for OpenProject.
 *
 * @public
 */
export const openProjectPlugin = createBackendPlugin({
  pluginId: 'openproject',
  register(env) {
    env.registerInit({
      deps: {
        cache: coreServices.cache,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
      },
      async init({ cache, catalog, config, httpAuth, httpRouter, logger }) {
        // Reading the section here stops the start when it is invalid.
        const openProject = readOpenProjectConfig(config);
        const { instance } = openProject;
        logger.info(
          `Using OpenProject instance '${instance.name}' at ${instance.baseUrl}`,
        );

        const source = new OpenProjectSource({
          client: new OpenProjectClient(instance),
          instance,
          cache,
          logger,
        });
        httpRouter.use(
          await createRouter({
            httpAuth,
            scopes: new EntityScopeReader({ catalog, config: openProject }),
            workPackages: new WorkPackageReader(source),
            details: new WorkPackageDetailReader(source),
          }),
        );
        httpRouter.addAuthPolicy({
          path: '/health',
          allow: 'unauthenticated',
        });
      },
    });
  },
});
