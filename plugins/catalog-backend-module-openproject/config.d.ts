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

import type { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';

export interface Config {
  catalog?: {
    providers?: {
      /** Imports the projects of OpenProject as Resource entities. */
      openproject?: {
        /** The name of the instance in openproject.instances. */
        [instance: string]: {
          /** Default: every 30 minutes, with a timeout of 3 minutes */
          schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
          /** Namespace of the entities. Default: default */
          namespace?: string;
          filter?: {
            /** Leaves out archived projects. Default: true */
            active?: boolean;
            /** Identifiers of projects to leave out, with their subprojects. */
            exclude?: string[];
            /** Imports only these projects and their subprojects. */
            subtreeOf?: string[];
          };
          /** Adds the project description to the entity. Default: true */
          includeDescription?: boolean;
          /**
           * Projects that only give structure, such as a division. They are
           * not imported. The projects below belong to the owner of `entity`.
           */
          structure?: Array<{
            /** Identifier of the project. */
            project: string;
            /** A Group, a User, or another entity with an owner. */
            entity: string;
          }>;
          /**
           * Takes this many levels from the top as structure, also without an
           * entry in `structure`. Default: 0
           */
          structureDepth?: number;
          /** Owners of single projects, by project identifier. */
          owners?: { [project: string]: string };
          /** Owner of the projects that get none in another way. */
          defaultOwner: string;
          /**
           * Sets `spec.system` of a project when all entities that name it are
           * Components of the same System. Default: false
           */
          fillSpecSystem?: boolean;
        };
      };
    };
  };
}
