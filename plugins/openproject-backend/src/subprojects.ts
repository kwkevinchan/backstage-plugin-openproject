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
import {
  isOpenProjectResource,
  readOpenProjectEntityRef,
  RELATION_TRACKED_IN,
} from '@kwkevinchan/backstage-plugin-openproject-common';

const targetsOf = (entity: Entity, relation: string): string[] =>
  (entity.relations ?? [])
    .filter(({ type }) => type === relation)
    .map(({ targetRef }) => targetRef);

/**
 * Finds the projects below those of an entity, on every level. They come
 * from the catalog and not from OpenProject, so what the import leaves out
 * stays out, and so does what the caller cannot read.
 */
export async function findSubprojects(
  entity: Entity,
  options: {
    annotationPrefix: string;
    /** Reads entities as the caller. */
    readEntities: (refs: string[]) => Promise<(Entity | undefined)[]>;
  },
): Promise<string[]> {
  const seen = new Set<string>();
  const readProjects = async (refs: string[]): Promise<Entity[]> => {
    const fresh = [...new Set(refs)].filter(ref => !seen.has(ref));
    if (fresh.length === 0) return [];
    fresh.forEach(ref => seen.add(ref));
    return (await options.readEntities(fresh)).filter(
      (item): item is Entity =>
        item !== undefined && isOpenProjectResource(item),
    );
  };

  const found: string[] = [];
  let level = isOpenProjectResource(entity)
    ? [entity]
    : await readProjects(targetsOf(entity, RELATION_TRACKED_IN));
  while (level.length > 0) {
    level = await readProjects(
      level.flatMap(project => targetsOf(project, RELATION_HAS_PART)),
    );
    found.push(
      ...level.flatMap(project => {
        try {
          return (
            readOpenProjectEntityRef(project, options.annotationPrefix)
              ?.projects ?? []
          );
        } catch {
          // Wrong annotations; the page of that project tells what is wrong.
          return [];
        }
      }),
    );
  }
  return found;
}
