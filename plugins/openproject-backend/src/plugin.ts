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
import { readOpenProjectConfig } from '@kwkevinchan/backstage-plugin-openproject-common';
import { createRouter } from './router';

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
        config: coreServices.rootConfig,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
      },
      async init({ config, httpRouter, logger }) {
        // Reading the section here stops the start when it is invalid.
        const { instance } = readOpenProjectConfig(config);
        logger.info(
          `Using OpenProject instance '${instance.name}' at ${instance.baseUrl}`,
        );

        httpRouter.use(await createRouter());
        httpRouter.addAuthPolicy({
          path: '/health',
          allow: 'unauthenticated',
        });
      },
    });
  },
});
