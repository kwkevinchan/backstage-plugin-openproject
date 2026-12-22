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
  type Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';

/** The System of a Component. Everything else has none here. */
function systemOf(entity: Entity): string | undefined {
  const system = entity.spec?.system;
  if (entity.kind !== 'Component' || typeof system !== 'string') {
    return undefined;
  }
  return stringifyEntityRef(
    parseEntityRef(system, {
      defaultKind: 'system',
      defaultNamespace: entity.metadata.namespace,
    }),
  );
}

/**
 * For each project the System that all entities with this project belong to.
 * A project has none as soon as one of them is in another System, in no
 * System or not a Component.
 */
export function findTrackingSystems(
  entities: Entity[],
  /** Identifiers of the projects that an entity names. */
  projectsOf: (entity: Entity) => string[],
): Map<string, string> {
  const systems = new Map<string, Set<string | undefined>>();
  for (const entity of entities) {
    for (const project of projectsOf(entity)) {
      const found = systems.get(project) ?? new Set();
      systems.set(project, found.add(systemOf(entity)));
    }
  }
  return new Map(
    [...systems].flatMap(([project, found]) => {
      const [system] = found;
      return found.size === 1 && system ? [[project, system] as const] : [];
    }),
  );
}
