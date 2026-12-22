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
  type HalLink,
  halLinkId,
  type HalProject,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import type { ProviderConfig } from './providerConfig';

/** A project that becomes an entity. */
export interface SelectedProject {
  project: HalProject;
  /** Identifier of the closest project above that becomes an entity too. */
  parent?: string;
  /** The entity of the closest project above that is in `structure`. */
  structureEntity?: string;
}

/**
 * Decides which projects become entities, and what they get from the
 * projects above them.
 */
export function selectProjects(
  projects: HalProject[],
  config: Pick<ProviderConfig, 'filter' | 'structure' | 'structureDepth'>,
): SelectedProject[] {
  const { filter, structure, structureDepth } = config;
  const byId = new Map(projects.map(project => [project.id, project]));

  /** From the closest one to the top. One the bot cannot see is undefined. */
  const ancestorsOf = (project: HalProject): (HalProject | undefined)[] =>
    ((project._links.ancestors as HalLink[] | undefined) ?? [])
      .map(link => byId.get(halLinkId(link) ?? 0))
      .reverse();

  const isBelow = (project: HalProject, roots: string[]): boolean =>
    [project, ...ancestorsOf(project)].some(
      item => item && roots.includes(item.identifier),
    );
  const isSelected = (project: HalProject): boolean =>
    (project.active || !filter.active) &&
    !isBelow(project, filter.exclude) &&
    (filter.subtreeOf.length === 0 || isBelow(project, filter.subtreeOf)) &&
    !structure.has(project.identifier) &&
    ancestorsOf(project).length >= structureDepth;

  return projects.filter(isSelected).map(project => {
    const ancestors = ancestorsOf(project).filter(item => item !== undefined);
    const above = ancestors.find(({ identifier }) => structure.has(identifier));
    return {
      project,
      parent: ancestors.find(isSelected)?.identifier,
      structureEntity: above && structure.get(above.identifier),
    };
  });
}
