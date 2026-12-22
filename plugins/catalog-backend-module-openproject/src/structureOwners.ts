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
import { isOpenProjectResource } from '@kwkevinchan/backstage-plugin-openproject-common';

const OWNER_KINDS = ['group', 'user'];

/**
 * The owner that an entity in `structure` gives to the projects below it:
 * the entity itself, or its owner when it cannot own anything.
 *
 * @throws Error when the entity stands for an OpenProject project, because
 * the owner of a project would then come from a project.
 */
export function ownerFromStructure(entity: Entity): string | undefined {
  if (isOpenProjectResource(entity)) {
    throw new Error(
      `structure names ${stringifyEntityRef(
        entity,
      )}, which is the entity of an OpenProject project; name the group or the entity that owns the projects below`,
    );
  }
  if (OWNER_KINDS.includes(entity.kind.toLocaleLowerCase('en-US'))) {
    return stringifyEntityRef(entity);
  }
  const owner = entity.spec?.owner;
  if (typeof owner !== 'string') return undefined;
  return stringifyEntityRef(
    parseEntityRef(owner, {
      defaultKind: 'group',
      defaultNamespace: entity.metadata.namespace,
    }),
  );
}
