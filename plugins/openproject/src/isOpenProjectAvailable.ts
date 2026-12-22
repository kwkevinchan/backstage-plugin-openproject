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

import type { Entity } from '@backstage/catalog-model';
import { type ApiHolder, configApiRef } from '@backstage/core-plugin-api';
import { hasOpenProjectAnnotation } from '@kwkevinchan/backstage-plugin-openproject-common';

/**
 * True when the entity names an OpenProject project. Made for the `if` of
 * `EntitySwitch.Case` and `EntityLayout.Route`.
 *
 * `EntitySwitch.Case` passes the APIs, and the function then uses
 * `openproject.annotationPrefix` of the configuration. Without them it uses
 * the default prefix.
 *
 * @public
 */
export function isOpenProjectAvailable(
  entity: Entity,
  context?: { apis: ApiHolder },
): boolean {
  const prefix = context?.apis
    .get(configApiRef)
    ?.getOptionalString('openproject.annotationPrefix');
  return hasOpenProjectAnnotation(entity, prefix);
}
