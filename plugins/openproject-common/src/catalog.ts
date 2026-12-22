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

/*
 * How OpenProject projects appear in the catalog.
 */

import type { Entity } from '@backstage/catalog-model';

/**
 * `spec.type` of the Resource entities that stand for OpenProject projects.
 *
 * @public
 */
export const OPENPROJECT_RESOURCE_TYPE = 'openproject-project';

/**
 * Relation from an entity to the OpenProject projects in its annotation.
 *
 * @public
 */
export const RELATION_TRACKED_IN = 'trackedIn';

/**
 * Relation from an OpenProject project to the entities that name it.
 *
 * @public
 */
export const RELATION_TRACKS = 'tracks';

/**
 * True for an entity that stands for an OpenProject project itself. Its
 * project annotation says which one it is, not which one it uses.
 *
 * @public
 */
export function isOpenProjectResource(entity: Entity): boolean {
  return (
    entity.kind.toLocaleLowerCase('en-US') === 'resource' &&
    entity.spec?.type === OPENPROJECT_RESOURCE_TYPE
  );
}
