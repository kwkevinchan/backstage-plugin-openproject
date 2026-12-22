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
  type HalPrincipal,
  type HalProject,
  type HalStatus,
  type HalWorkPackage,
  halLink,
  halLinkId,
  type PrincipalDto,
  type ProjectDto,
  type StatusDto,
  type WorkPackageDto,
} from '@kwkevinchan/backstage-plugin-openproject-common';

/** The page of a project in OpenProject. */
const projectUrl = (baseUrl: string, identifier: string): string =>
  `${baseUrl}/projects/${encodeURIComponent(identifier)}`;

/** The list of work packages in OpenProject, of one project or of all. */
export const workPackagesUrl = (
  baseUrl: string,
  projects: ProjectDto[],
): string =>
  `${projects.length === 1 ? projects[0].url : baseUrl}/work_packages`;

export const workPackageUrl = (baseUrl: string, id: number): string =>
  `${baseUrl}/work_packages/${id}`;

export const toProjectDto = (
  baseUrl: string,
  { id, identifier, name }: HalProject,
): ProjectDto => ({
  id,
  identifier,
  name,
  url: projectUrl(baseUrl, identifier),
});

export const toStatusDto = ({
  id,
  name,
  isClosed,
  color,
}: HalStatus): StatusDto => ({ id, name, isClosed, color: color ?? undefined });

export const toPrincipalDto = ({
  _type,
  id,
  name,
}: HalPrincipal): PrincipalDto => ({
  kind: _type === 'Group' ? 'group' : 'user',
  id,
  name,
});

/** A user or group that a work package links to. */
export function linkedPrincipal(
  workPackage: HalWorkPackage,
  rel: string,
): PrincipalDto | undefined {
  const link = halLink(workPackage, rel);
  const id = halLinkId(link);
  if (!link || id === undefined) return undefined;
  return {
    kind: /\/groups\/\d+$/.test(link.href) ? 'group' : 'user',
    id,
    name: link.title ?? `#${id}`,
  };
}

export function toWorkPackageDto(
  workPackage: HalWorkPackage,
  context: {
    baseUrl: string;
    /** Those the list is limited to. */
    projects: ProjectDto[];
    statuses: StatusDto[];
  },
): WorkPackageDto {
  const { baseUrl, projects, statuses } = context;
  const { id } = workPackage;
  const title = (rel: string) => halLink(workPackage, rel)?.title;

  const projectId = halLinkId(halLink(workPackage, 'project'));
  const project = projects.find(item => item.id === projectId);
  if (!project) {
    throw new Error(`Work package ${id} is not in the requested projects`);
  }

  const statusId = halLinkId(halLink(workPackage, 'status'));
  const status = statuses.find(item => item.id === statusId);
  const parentId = halLinkId(halLink(workPackage, 'parent'));

  return {
    id,
    subject: workPackage.subject,
    project: {
      id: project.id,
      identifier: project.identifier,
      name: project.name,
    },
    type: title('type') ?? '',
    status: {
      name: status?.name ?? title('status') ?? '',
      isClosed: status?.isClosed ?? false,
      color: status?.color,
    },
    priority: title('priority'),
    assignee: linkedPrincipal(workPackage, 'assignee'),
    version: title('targetVersions'),
    parent:
      parentId === undefined
        ? undefined
        : { id: parentId, subject: title('parent') },
    startDate: workPackage.startDate ?? workPackage.date ?? undefined,
    dueDate: workPackage.dueDate ?? workPackage.date ?? undefined,
    percentageDone: workPackage.percentageDone ?? undefined,
    spentTime: workPackage.spentTime ?? undefined,
    updatedAt: workPackage.updatedAt,
    url: workPackageUrl(baseUrl, id),
  };
}
