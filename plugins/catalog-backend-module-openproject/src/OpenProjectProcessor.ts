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
  getCompoundEntityRef,
  parseEntityRef,
  RELATION_HAS_PART,
  RELATION_PART_OF,
} from '@backstage/catalog-model';
import {
  type CatalogProcessor,
  type CatalogProcessorEmit,
  processingResult,
} from '@backstage/plugin-catalog-node';
import {
  isOpenProjectResource,
  openProjectAnnotations,
  type OpenProjectConfig,
  RELATION_TRACKED_IN,
  RELATION_TRACKS,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { projectEntityRef } from './projectEntityRef';
import { trackedProjects } from './trackedProjects';

/**
 * Adds the relations of OpenProject projects: to their parent project, and
 * to the entities that name them in their annotation. The annotation of a
 * project itself is its identity and gives no relation.
 */
export class OpenProjectProcessor implements CatalogProcessor {
  constructor(
    private readonly options: {
      config: OpenProjectConfig;
      /** Namespace of the entities of the projects. */
      namespace: string;
    },
  ) {}

  getProcessorName(): string {
    return 'OpenProjectProcessor';
  }

  async postProcessEntity(
    entity: Entity,
    _location: unknown,
    emit: CatalogProcessorEmit,
  ): Promise<Entity> {
    const { config } = this.options;
    if (isOpenProjectResource(entity)) {
      const { parentProject } = openProjectAnnotations(config.annotationPrefix);
      const parent = entity.metadata.annotations?.[parentProject];
      if (parent) {
        this.relate(
          entity,
          parent,
          [RELATION_PART_OF, RELATION_HAS_PART],
          emit,
        );
      }
      return entity;
    }
    for (const project of trackedProjects(entity, config)) {
      this.relate(
        entity,
        project,
        [RELATION_TRACKED_IN, RELATION_TRACKS],
        emit,
      );
    }
    return entity;
  }

  private relate(
    entity: Entity,
    project: string,
    [type, reverseType]: [string, string],
    emit: CatalogProcessorEmit,
  ) {
    const source = getCompoundEntityRef(entity);
    const target = parseEntityRef(
      projectEntityRef(project, this.options.namespace),
    );
    emit(processingResult.relation({ source, type, target }));
    emit(
      processingResult.relation({
        source: target,
        type: reverseType,
        target: source,
      }),
    );
  }
}
