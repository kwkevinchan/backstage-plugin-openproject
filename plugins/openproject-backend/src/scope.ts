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

import type { BackstageCredentials } from '@backstage/backend-plugin-api';
import { CATALOG_FILTER_EXISTS } from '@backstage/catalog-client';
import {
  type CompoundEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { InputError, NotFoundError } from '@backstage/errors';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import {
  isOpenProjectResource,
  type OpenProjectConfig,
  openProjectAnnotations,
  readOpenProjectEntityRef,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { findSubprojects } from './subprojects';

/** The part of OpenProject that a request may read. */
export interface EntityScope {
  /**
   * Identifiers of the projects in the annotation of the entity, and of
   * their subprojects when the caller asked for them.
   */
  projects: string[];
  /** Identifiers of the projects in the annotation alone. */
  ownProjects: string[];
  queryId?: number;
}

/**
 * Finds out what an entity gives access to. Always asks the catalog as the
 * caller, so an entity that the caller cannot read is not found. Every route
 * does this before it touches the cache.
 */
export class EntityScopeReader {
  constructor(
    private readonly options: {
      catalog: CatalogService;
      config: OpenProjectConfig;
    },
  ) {}

  async read(
    entityRef: CompoundEntityRef,
    credentials: BackstageCredentials,
    options: { includeSubprojects: boolean },
  ): Promise<EntityScope> {
    const { catalog, config } = this.options;
    const entity = await catalog.getEntityByRef(entityRef, { credentials });
    if (!entity) throw new NotFoundError('Entity not found');

    const ref = readOpenProjectEntityRef(entity, config.annotationPrefix);
    if (!ref) {
      throw new NotFoundError('The entity is not linked to OpenProject');
    }
    if (ref.instance && ref.instance !== config.instance.name) {
      const { instance } = openProjectAnnotations(config.annotationPrefix);
      throw new InputError(
        `Annotation ${instance} names '${ref.instance}', which is not configured`,
      );
    }
    const subprojects = options.includeSubprojects
      ? await findSubprojects(entity, {
          annotationPrefix: config.annotationPrefix,
          readEntities: async entityRefs =>
            (
              await catalog.getEntitiesByRefs({ entityRefs }, { credentials })
            ).items,
        })
      : [];
    return {
      projects: [...new Set([...ref.projects, ...subprojects])],
      ownProjects: ref.projects,
      queryId: ref.queryId,
    };
  }

  /** Finds an entity that the caller can read and that names the project. */
  async findEntityRef(
    project: string,
    credentials: BackstageCredentials,
  ): Promise<string | undefined> {
    const { catalog, config } = this.options;
    const names = openProjectAnnotations(config.annotationPrefix);
    // The annotation can hold several projects, so the catalog cannot
    // compare it.
    const { items } = await catalog.getEntities(
      {
        filter: {
          [`metadata.annotations.${names.project}`]: CATALOG_FILTER_EXISTS,
        },
        fields: ['kind', 'metadata', 'spec.type'],
      },
      { credentials },
    );
    const found = items.filter(entity => {
      try {
        const ref = readOpenProjectEntityRef(entity, config.annotationPrefix);
        return (
          ref?.projects.includes(project) &&
          (ref.instance ?? config.instance.name) === config.instance.name
        );
      } catch {
        // Wrong annotations; the page of the entity tells what is wrong.
        return false;
      }
    });
    // Rather the software than the project itself.
    const best =
      found.find(entity => !isOpenProjectResource(entity)) ?? found[0];
    return best && stringifyEntityRef(best);
  }
}
