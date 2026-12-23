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

import type { ActionsRegistryService } from '@backstage/backend-plugin-api/alpha';
import { toError } from '@backstage/errors';
import {
  OpenProjectUnavailableError,
  OpenProjectUnconfirmedError,
} from './errors';

/**
 * A registry whose actions log why they refuse a call. Without
 * `@kwkevinchan/backstage-plugin-scaffolder-backend-module-openproject`, the
 * Scaffolder shows its user only the status code of the answer, so the log
 * keeps the reason visible; with the module installed, the task page shows the
 * reason directly as well.
 */
export function withRefusalLog(
  registry: ActionsRegistryService,
): ActionsRegistryService {
  return {
    register: options =>
      registry.register({
        ...options,
        action: async context => {
          try {
            return await options.action(context);
          } catch (error) {
            // These two are in the log already, with their cause.
            if (
              !(error instanceof OpenProjectUnavailableError) &&
              !(error instanceof OpenProjectUnconfirmedError)
            ) {
              // On one line: the reason can repeat what the caller sent.
              const reason = toError(error).message.replace(/\s+/g, ' ');
              context.logger.warn(`Action '${options.name}' failed: ${reason}`);
            }
            throw error;
          }
        },
      }),
  };
}
