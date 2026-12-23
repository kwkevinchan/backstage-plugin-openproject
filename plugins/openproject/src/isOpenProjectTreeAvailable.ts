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
import { isOpenProjectAvailable } from './isOpenProjectAvailable';

const lower = (text: string) => text.toLocaleLowerCase('en-US');

/**
 * True when the entity has a project tree: it names an OpenProject project,
 * or its kind is in `openproject.tree.showOn` of the configuration.
 *
 * `EntityLayout.Route` does not pass the APIs, so there only the annotation
 * counts. Name the kinds in the condition of the route instead.
 *
 * @public
 */
export function isOpenProjectTreeAvailable(
  entity: Entity,
  context?: { apis: ApiHolder },
): boolean {
  const kinds =
    context?.apis
      .get(configApiRef)
      ?.getOptionalConfigArray('openproject.tree.showOn')
      ?.map(item => lower(item.getString('kind'))) ?? [];
  return (
    kinds.includes(lower(entity.kind)) ||
    isOpenProjectAvailable(entity, context)
  );
}
