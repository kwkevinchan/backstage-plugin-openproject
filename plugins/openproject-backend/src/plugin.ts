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
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { eventsServiceRef } from '@backstage/plugin-events-node';
import {
  OpenProjectClient,
  readOpenProjectConfig,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { registerReadActions, registerWriteActions } from './actions';
import { AuthorReader } from './author';
import { OpenProjectSource } from './OpenProjectSource';
import { ProjectCreator } from './ProjectCreator';
import { ProjectTreeReader } from './ProjectTreeReader';
import { withRefusalLog } from './refusalLog';
import { createRouter } from './router';
import { EntityScopeReader } from './scope';
import { createWebhookRouter } from './webhook';
import { createUserAuth } from './userAuth';
import { WorkPackageDetailReader } from './WorkPackageDetailReader';
import { WorkPackageReader } from './WorkPackageReader';
import { WorkPackageWriter } from './WorkPackageWriter';
import { WorkPackageWrites } from './WorkPackageWrites';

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
        actionsRegistry: actionsRegistryServiceRef,
        auth: coreServices.auth,
        cache: coreServices.cache,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        database: coreServices.database,
        discovery: coreServices.discovery,
        events: eventsServiceRef,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        scheduler: coreServices.scheduler,
      },
      async init({
        actionsRegistry,
        auth,
        cache,
        catalog,
        config,
        database,
        discovery,
        events,
        httpAuth,
        httpRouter,
        logger,
        scheduler,
      }) {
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
        const { write } = openProject;
        const scopes = new EntityScopeReader({ catalog, config: openProject });
        const { maxProjectsPerQuery } = openProject.tree;
        const workPackages = new WorkPackageReader(source, {
          maxProjectsPerQuery,
        });
        const details = new WorkPackageDetailReader(source, {
          withAllowedStatuses: write.enabled,
        });
        const registry = withRefusalLog(actionsRegistry);
        registerReadActions(registry, { scopes, workPackages, details });

        let writes: WorkPackageWrites | undefined;
        if (write.enabled) {
          const authors = new AuthorReader({
            auth,
            catalog,
            allowedPlugins: write.allowedPlugins,
          });
          writes = new WorkPackageWrites({
            authors,
            scopes,
            writer: new WorkPackageWriter(source, details),
          });
          registerWriteActions(registry, {
            writes,
            projects: new ProjectCreator(source, authors),
          });
        }

        if (instance.webhookSecret) {
          // First, because the other routes read the body as JSON.
          httpRouter.use(
            createWebhookRouter({
              secret: instance.webhookSecret,
              source,
              events,
              logger,
            }),
          );
          httpRouter.addAuthPolicy({
            path: '/webhook',
            allow: 'unauthenticated',
          });
        }
        if (instance.userAuth) {
          const { router } = await createUserAuth({
            instance,
            userAuth: instance.userAuth,
            appBaseUrl: config.getString('app.baseUrl'),
            database,
            discovery,
            httpAuth,
            logger,
            scheduler,
          });
          httpRouter.use(router);
          // The way back from OpenProject; it checks the user by the cookie.
          httpRouter.addAuthPolicy({
            path: '/auth/callback',
            allow: 'unauthenticated',
          });
        }
        httpRouter.use(
          await createRouter({
            httpAuth,
            scopes,
            workPackages,
            details,
            trees: new ProjectTreeReader(source, { maxProjectsPerQuery }),
            writes,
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
