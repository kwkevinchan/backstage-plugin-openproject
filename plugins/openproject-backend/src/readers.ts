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

import type { OpenProjectConfig } from '@kwkevinchan/backstage-plugin-openproject-common';
import type { OpenProjectSource } from './OpenProjectSource';
import { ProjectTreeReader } from './ProjectTreeReader';
import { WorkPackageDetailReader } from './WorkPackageDetailReader';
import { WorkPackageReader } from './WorkPackageReader';

/** Everything that reads OpenProject, with the same account. */
export interface Readers {
  workPackages: WorkPackageReader;
  details: WorkPackageDetailReader;
  trees: ProjectTreeReader;
}

export function createReaders(
  source: OpenProjectSource,
  config: OpenProjectConfig,
): Readers {
  const { maxProjectsPerQuery } = config.tree;
  return {
    workPackages: new WorkPackageReader(source, { maxProjectsPerQuery }),
    details: new WorkPackageDetailReader(source, {
      withAllowedStatuses: config.write.enabled,
    }),
    trees: new ProjectTreeReader(source, { maxProjectsPerQuery }),
  };
}
