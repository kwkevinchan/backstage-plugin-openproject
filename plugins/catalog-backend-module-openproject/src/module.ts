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
  createBackendModule,
} from '@backstage/backend-plugin-api';
import {
  catalogProcessingExtensionPoint,
  catalogServiceRef,
} from '@backstage/plugin-catalog-node';
import { eventsServiceRef } from '@backstage/plugin-events-node';
import {
  OpenProjectClient,
  readOpenProjectConfig,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { OpenProjectEntityProvider } from './OpenProjectEntityProvider';
import { OpenProjectProcessor } from './OpenProjectProcessor';
import { readProviderConfig } from './providerConfig';

/**
 * Catalog backend module for OpenProject.
 *
 * @public
 */
export const catalogModuleOpenProject = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'openproject',
  register(env) {
    env.registerInit({
      deps: {
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        events: eventsServiceRef,
        logger: coreServices.logger,
        processing: catalogProcessingExtensionPoint,
        scheduler: coreServices.scheduler,
      },
      async init({
        auth,
        catalog,
        config,
        events,
        logger,
        processing,
        scheduler,
      }) {
        // Reading both sections here stops the start when one is invalid.
        const openProject = readOpenProjectConfig(config);
        const { instance } = openProject;
        const provider = readProviderConfig(config, instance.name);
        if (!provider) {
          logger.info(
            `No projects are imported: catalog.providers.openproject.${instance.name} is not set`,
          );
          return;
        }

        processing.addEntityProvider(
          new OpenProjectEntityProvider({
            auth,
            catalog,
            client: new OpenProjectClient(instance),
            config: provider,
            events,
            logger,
            openProject,
            taskRunner: scheduler.createScheduledTaskRunner(provider.schedule),
          }),
        );
        processing.addProcessor(
          new OpenProjectProcessor({
            config: openProject,
            namespace: provider.namespace,
          }),
        );
      },
    });
  },
});
