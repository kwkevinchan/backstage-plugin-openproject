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
import {
  type OpenProjectConfig,
  readOpenProjectEntityRef,
} from '@kwkevinchan/backstage-plugin-openproject-common';

/**
 * The identifiers of the projects that an entity names. None when its
 * annotations are wrong or name another instance: that is shown where the
 * entity uses them and must not keep it out of the catalog.
 */
export function trackedProjects(
  entity: Entity,
  config: Pick<OpenProjectConfig, 'annotationPrefix' | 'instance'>,
): string[] {
  try {
    const ref = readOpenProjectEntityRef(entity, config.annotationPrefix);
    if (!ref || (ref.instance && ref.instance !== config.instance.name)) {
      return [];
    }
    return ref.projects;
  } catch {
    return [];
  }
}
