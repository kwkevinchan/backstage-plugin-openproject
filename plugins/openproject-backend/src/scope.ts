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
  type Entity,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { InputError, NotFoundError } from '@backstage/errors';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import {
  isOpenProjectResource,
  type OpenProjectConfig,
  type OpenProjectEntityRef,
  openProjectAnnotations,
  readOpenProjectEntityRef,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import {
  buildProjectTree,
  findNode,
  projectsOf,
  type TreeNode,
} from './projectTree';
import { findSubprojects } from './subprojects';

const NOT_LINKED = 'The entity is not linked to OpenProject';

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
  /**
   * The projects come from the project tree. Those that the bot cannot see
   * are left out there, where they would be an error on the entity itself.
   */
  isTree?: boolean;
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
    const entity = await this.getEntity(entityRef, credentials);
    const ref = this.readLink(entity);
    if (!ref) throw new NotFoundError(NOT_LINKED);
    const subprojects = options.includeSubprojects
      ? await findSubprojects(entity, {
          annotationPrefix: this.options.config.annotationPrefix,
          readEntities: this.entitiesReader(credentials),
        })
      : [];
    return {
      projects: [...new Set([...ref.projects, ...subprojects])],
      ownProjects: ref.projects,
      queryId: ref.queryId,
    };
  }

  /** The project tree of an entity, as far as the caller can read it. */
  async readTree(
    entityRef: CompoundEntityRef,
    credentials: BackstageCredentials,
  ): Promise<TreeNode> {
    return (await this.readEntityWithTree(entityRef, credentials)).tree;
  }

  /** Everything in the project tree, or below one of its nodes. */
  async readTreeScope(
    entityRef: CompoundEntityRef,
    credentials: BackstageCredentials,
    nodeId?: string,
  ): Promise<EntityScope> {
    const { tree, ref } = await this.readEntityWithTree(entityRef, credentials);
    const node = nodeId === undefined ? tree : findNode(tree, nodeId);
    if (!node) throw new NotFoundError(`Node '${nodeId}' is not in the tree`);
    return {
      projects: projectsOf(node),
      ownProjects: ref?.projects ?? [],
      isTree: true,
    };
  }

  private async readEntityWithTree(
    entityRef: CompoundEntityRef,
    credentials: BackstageCredentials,
  ) {
    const { config } = this.options;
    const { relations, maxDepth, showOn } = config.tree;
    const entity = await this.getEntity(entityRef, credentials);
    const ref = this.readLink(entity);
    const hasTree = showOn.some(
      ({ kind }) =>
        kind.toLocaleLowerCase('en-US') ===
        entity.kind.toLocaleLowerCase('en-US'),
    );
    if (!ref && !hasTree) throw new NotFoundError(NOT_LINKED);

    const tree = await buildProjectTree(entity, {
      annotationPrefix: config.annotationPrefix,
      instanceName: config.instance.name,
      relations,
      maxDepth,
      readEntities: this.entitiesReader(credentials),
    });
    return { tree, ref };
  }

  private async getEntity(
    entityRef: CompoundEntityRef,
    credentials: BackstageCredentials,
  ): Promise<Entity> {
    const { catalog } = this.options;
    const entity = await catalog.getEntityByRef(entityRef, { credentials });
    if (!entity) throw new NotFoundError('Entity not found');
    return entity;
  }

  private entitiesReader(credentials: BackstageCredentials) {
    const { catalog } = this.options;
    return async (entityRefs: string[]) =>
      (await catalog.getEntitiesByRefs({ entityRefs }, { credentials })).items;
  }

  /** What the annotations of the entity say, or an error about them. */
  private readLink(entity: Entity): OpenProjectEntityRef | undefined {
    const { annotationPrefix, instance } = this.options.config;
    const ref = readOpenProjectEntityRef(entity, annotationPrefix);
    if (ref?.instance && ref.instance !== instance.name) {
      const names = openProjectAnnotations(annotationPrefix);
      throw new InputError(
        `Annotation ${names.instance} names '${ref.instance}', which is not configured`,
      );
    }
    return ref;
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
