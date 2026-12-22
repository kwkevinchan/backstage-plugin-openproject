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

import { type Entity, RELATION_HAS_PART } from '@backstage/catalog-model';
import { isOpenProjectResource } from '@kwkevinchan/backstage-plugin-openproject-common';

/**
 * True for an OpenProject project in the catalog that has subprojects there.
 * Use it as the condition of the subprojects card in the legacy frontend
 * system.
 *
 * @public
 */
export const hasOpenProjectSubprojects = (entity: Entity): boolean =>
  isOpenProjectResource(entity) &&
  Boolean(entity.relations?.some(({ type }) => type === RELATION_HAS_PART));
