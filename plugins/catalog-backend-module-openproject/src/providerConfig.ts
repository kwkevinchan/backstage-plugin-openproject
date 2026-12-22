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
  readSchedulerServiceTaskScheduleDefinitionFromConfig,
  type SchedulerServiceTaskScheduleDefinition,
} from '@backstage/backend-plugin-api';
import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import type { Config } from '@backstage/config';
import { projectEntityRef } from './projectEntityRef';

const SECTION = 'catalog.providers.openproject';

/** The configuration of the provider for one OpenProject instance. */
export interface ProviderConfig {
  instanceName: string;
  schedule: SchedulerServiceTaskScheduleDefinition;
  namespace: string;
  filter: {
    active: boolean;
    exclude: string[];
    subtreeOf: string[];
  };
  includeDescription: boolean;
  /** From the identifier of a project that is only structure to an entity. */
  structure: Map<string, string>;
  structureDepth: number;
  /** From the identifier of a project to its owner. */
  owners: Map<string, string>;
  defaultOwner: string;
  fillSpecSystem: boolean;
}

/** Owners are groups unless they say something else. */
const ownerRef = (value: string): string =>
  stringifyEntityRef(parseEntityRef(value, { defaultKind: 'group' }));

function readStructure(config: Config, namespace: string): Map<string, string> {
  const items = config.getOptionalConfigArray('structure') ?? [];
  const structure = new Map(
    items.map(item => [
      item.getString('project'),
      stringifyEntityRef(parseEntityRef(item.getString('entity'))),
    ]),
  );
  // A project cannot get its owner from itself. More is checked when the
  // projects are known.
  const own = new Set(
    [...structure.keys()].map(project => projectEntityRef(project, namespace)),
  );
  for (const [project, entity] of structure) {
    if (own.has(entity)) {
      throw new Error(
        `Configuration ${SECTION}: structure of '${project}' names ${entity}, which is the entity of an OpenProject project; name the group or the entity that owns the projects below`,
      );
    }
  }
  return structure;
}

function readProvider(instanceName: string, config: Config): ProviderConfig {
  const filter = config.getOptionalConfig('filter');
  const namespace = config.getOptionalString('namespace') ?? 'default';
  const structureDepth = config.getOptionalNumber('structureDepth') ?? 0;
  if (!Number.isInteger(structureDepth) || structureDepth < 0) {
    throw new Error(
      `Configuration ${SECTION}: structureDepth must be 0 or a positive integer, got ${structureDepth}`,
    );
  }
  const owners = config.getOptional<Record<string, string>>('owners') ?? {};
  return {
    instanceName,
    schedule: config.has('schedule')
      ? readSchedulerServiceTaskScheduleDefinitionFromConfig(
          config.getConfig('schedule'),
        )
      : { frequency: { minutes: 30 }, timeout: { minutes: 3 } },
    namespace,
    filter: {
      active: filter?.getOptionalBoolean('active') ?? true,
      exclude: filter?.getOptionalStringArray('exclude') ?? [],
      subtreeOf: filter?.getOptionalStringArray('subtreeOf') ?? [],
    },
    includeDescription: config.getOptionalBoolean('includeDescription') ?? true,
    structure: readStructure(config, namespace),
    structureDepth,
    owners: new Map(
      Object.entries(owners).map(([project, owner]) => [
        project,
        ownerRef(owner),
      ]),
    ),
    defaultOwner: ownerRef(config.getString('defaultOwner')),
    fillSpecSystem: config.getOptionalBoolean('fillSpecSystem') ?? false,
  };
}

/**
 * Reads the provider for the configured OpenProject instance. Returns
 * `undefined` when there is none: the import is optional.
 */
export function readProviderConfig(
  rootConfig: Config,
  instanceName: string,
): ProviderConfig | undefined {
  const providers = rootConfig.getOptionalConfig(SECTION);
  const unknown = providers?.keys().find(name => name !== instanceName);
  if (unknown) {
    throw new Error(
      `Configuration ${SECTION}: '${unknown}' is not in openproject.instances, which has '${instanceName}'`,
    );
  }
  const config = providers?.getOptionalConfig(instanceName);
  return config && readProvider(instanceName, config);
}
