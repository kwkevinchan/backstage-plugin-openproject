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
  type BackstageCredentials,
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
import { Accounts } from './accounts';
import { registerReadActions, registerWriteActions } from './actions';
import { AuthorReader } from './author';
import { OpenProjectSource } from './OpenProjectSource';
import { ProjectCreator } from './ProjectCreator';
import { createReaders } from './readers';
import { withRefusalLog } from './refusalLog';
import { createRouter } from './router';
import { EntityScopeReader } from './scope';
import { createWebhookRouter } from './webhook';
import { createUserAuth } from './userAuth';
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

        const bot = new OpenProjectSource({
          client: new OpenProjectClient(instance),
          instance,
          cache,
          logger,
        });
        const users =
          instance.userAuth &&
          (await createUserAuth({
            instance,
            userAuth: instance.userAuth,
            appBaseUrl: config.getString('app.baseUrl'),
            database,
            discovery,
            httpAuth,
            logger,
            scheduler,
          }));
        const { identity, write } = openProject;
        const authors = new AuthorReader({
          auth,
          catalog,
          allowedPlugins: write.allowedPlugins,
        });
        const accounts = new Accounts({
          auth,
          identity,
          bot,
          authors,
          userAuth: users?.userAuth,
        });
        const scopes = new EntityScopeReader({ catalog, config: openProject });
        const readersFor = async (credentials: BackstageCredentials) =>
          createReaders(await accounts.forRead(credentials), openProject);
        const registry = withRefusalLog(actionsRegistry);
        registerReadActions(registry, { scopes, readersFor });

        let writes: WorkPackageWrites | undefined;
        if (write.enabled) {
          writes = new WorkPackageWrites({
            accounts,
            scopes,
            writerFor: source =>
              new WorkPackageWriter(
                source,
                createReaders(source, openProject).details,
              ),
          });
          registerWriteActions(registry, {
            writes,
            projects: new ProjectCreator(bot, authors),
            identity,
          });
        }

        if (instance.webhookSecret) {
          // First, because the other routes read the body as JSON.
          httpRouter.use(
            createWebhookRouter({
              secret: instance.webhookSecret,
              source: bot,
              events,
              logger,
            }),
          );
          httpRouter.addAuthPolicy({
            path: '/webhook',
            allow: 'unauthenticated',
          });
        }
        if (users) {
          httpRouter.use(users.router);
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
            readersFor,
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
