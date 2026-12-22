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
  ANNOTATION_LOCATION,
  ANNOTATION_ORIGIN_LOCATION,
  type ResourceEntity,
} from '@backstage/catalog-model';
import {
  type HalProject,
  OPENPROJECT_RESOURCE_TYPE,
  type OpenProjectAnnotationNames,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { projectEntityName } from './projectEntityRef';

/** Builds the entity of a project. */
export function toResourceEntity(
  project: HalProject,
  options: {
    baseUrl: string;
    instanceName: string;
    annotations: OpenProjectAnnotationNames;
    namespace: string;
    includeDescription: boolean;
    parent?: string;
    owner: string;
    system?: string;
  },
): ResourceEntity {
  const { annotations, parent, system } = options;
  const { identifier } = project;
  const url = `${options.baseUrl}/projects/${encodeURIComponent(identifier)}`;
  const description =
    options.includeDescription && project.description?.raw?.trim();

  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Resource',
    metadata: {
      name: projectEntityName(identifier),
      namespace: options.namespace,
      title: project.name,
      ...(description && { description }),
      annotations: {
        [ANNOTATION_LOCATION]: `url:${url}`,
        [ANNOTATION_ORIGIN_LOCATION]: `url:${url}`,
        [annotations.instance]: options.instanceName,
        [annotations.project]: identifier,
        ...(parent && { [annotations.parentProject]: parent }),
      },
      links: [{ url, title: 'Open in OpenProject' }],
    },
    spec: {
      type: OPENPROJECT_RESOURCE_TYPE,
      owner: options.owner,
      ...(system && { system }),
    },
  };
}
