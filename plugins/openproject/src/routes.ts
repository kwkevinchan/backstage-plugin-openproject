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
  createExternalRouteRef,
  createRouteRef,
} from '@backstage/core-plugin-api';

/** The OpenProject tab of an entity. */
export const entityContentRouteRef = createRouteRef({
  id: 'openproject:entity-content',
});

/** The project tree tab of an entity. */
export const entityTreeRouteRef = createRouteRef({
  id: 'openproject:entity-tree',
});

/** The list of the catalog. */
export const catalogIndexRouteRef = createExternalRouteRef({
  id: 'openproject:catalog-index',
  optional: true,
  defaultTarget: 'catalog.catalogIndex',
});
