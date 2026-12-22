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
import { InputError } from '@backstage/errors';

/**
 * Prefix of the annotations when `openproject.annotationPrefix` is not set.
 *
 * @public
 */
export const DEFAULT_ANNOTATION_PREFIX = 'openproject.org';

/**
 * Full names of the annotations for one prefix.
 *
 * @public
 */
export interface OpenProjectAnnotationNames {
  /** Identifiers of the OpenProject projects, separated by commas. */
  project: string;
  /** Id of a saved, public OpenProject query. */
  queryId: string;
  /** Name of the OpenProject instance in the configuration. */
  instance: string;
  /** Identifier of the closest imported parent project. Set by the catalog provider. */
  parentProject: string;
}

/**
 * What the annotations of an entity say about OpenProject.
 *
 * @public
 */
export interface OpenProjectEntityRef {
  /** Project identifiers, without duplicates, in the order of the annotation. */
  projects: string[];
  queryId?: number;
  instance?: string;
}

/**
 * Returns the annotation names for a prefix.
 *
 * @public
 */
export function openProjectAnnotations(
  prefix: string = DEFAULT_ANNOTATION_PREFIX,
): OpenProjectAnnotationNames {
  return {
    project: `${prefix}/project`,
    queryId: `${prefix}/query-id`,
    instance: `${prefix}/instance`,
    parentProject: `${prefix}/parent-project`,
  };
}

const splitProjects = (value: string | undefined): string[] => [
  ...new Set(
    (value ?? '')
      .split(',')
      .map(part => part.trim())
      .filter(Boolean),
  ),
];

/**
 * True when the entity names at least one OpenProject project.
 *
 * @public
 */
export function hasOpenProjectAnnotation(
  entity: Entity,
  prefix?: string,
): boolean {
  const names = openProjectAnnotations(prefix);
  return splitProjects(entity.metadata.annotations?.[names.project]).length > 0;
}

/**
 * Reads the OpenProject annotations of an entity. Returns `undefined` when
 * the entity names no project.
 *
 * @throws InputError when the annotations contradict each other or a project
 * is a numeric id.
 *
 * @public
 */
export function readOpenProjectEntityRef(
  entity: Entity,
  prefix?: string,
): OpenProjectEntityRef | undefined {
  const names = openProjectAnnotations(prefix);
  const annotations = entity.metadata.annotations ?? {};
  const projects = splitProjects(annotations[names.project]);
  if (projects.length === 0) return undefined;

  // The catalog relations match projects by identifier, without a call to
  // OpenProject, so a numeric id cannot work there.
  const numeric = projects.find(project => /^\d+$/.test(project));
  if (numeric) {
    throw new InputError(
      `Annotation ${names.project} has the numeric id '${numeric}'; use the project identifier`,
    );
  }

  const ref: OpenProjectEntityRef = { projects };

  const queryId = annotations[names.queryId]?.trim();
  if (queryId) {
    if (!/^[1-9]\d*$/.test(queryId)) {
      throw new InputError(
        `Annotation ${names.queryId} must be the number of an OpenProject query, got '${queryId}'`,
      );
    }
    if (projects.length > 1) {
      throw new InputError(
        `Annotation ${names.queryId} needs exactly one project in ${names.project}`,
      );
    }
    ref.queryId = Number(queryId);
  }

  const instance = annotations[names.instance]?.trim();
  if (instance) ref.instance = instance;

  return ref;
}
