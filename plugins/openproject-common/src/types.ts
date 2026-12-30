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

/*
 * The answers of the backend plugin, shared with the frontend plugin.
 */

/**
 * A user or a group.
 *
 * @public
 */
export interface PrincipalDto {
  kind: 'user' | 'group';
  id: number;
  name: string;
}

/**
 * An OpenProject project that an entity is linked to.
 *
 * @public
 */
export interface ProjectDto {
  id: number;
  identifier: string;
  name: string;
  /** The project in OpenProject. */
  url: string;
}

/**
 * A status of work packages.
 *
 * @public
 */
export interface StatusDto {
  id: number;
  name: string;
  isClosed: boolean;
  /** As set in OpenProject, for example `#1098AD`. */
  color?: string;
}

/**
 * A work package in a list.
 *
 * @public
 */
export interface WorkPackageDto {
  id: number;
  subject: string;
  project: { id: number; identifier: string; name: string };
  type: string;
  status: { name: string; isClosed: boolean; color?: string };
  priority?: string;
  assignee?: PrincipalDto;
  /** The first target version. */
  version?: string;
  /** Without a subject when the bot cannot see the parent. */
  parent?: { id: number; subject?: string };
  /** YYYY-MM-DD */
  startDate?: string;
  /** YYYY-MM-DD */
  dueDate?: string;
  percentageDone?: number;
  /** ISO 8601 duration */
  spentTime?: string;
  /** ISO 8601 */
  updatedAt: string;
  /** The work package in OpenProject. */
  url: string;
}

/**
 * One page of work packages.
 *
 * @public
 */
export interface WorkPackagePage {
  items: WorkPackageDto[];
  total: number;
  /** Page number, starts at 1. */
  offset: number;
  pageSize: number;
  /** The work packages in OpenProject. */
  projectUrl: string;
}

/**
 * Another work package that one is connected to. Without a subject and a
 * status when OpenProject does not tell them.
 *
 * @public
 */
export interface LinkedWorkPackageDto {
  id: number;
  subject?: string;
  status?: string;
}

/**
 * Everything the drawer shows of a work package, except its activities.
 *
 * OpenProject leaves out the parent, the children and the relations that the
 * bot cannot see.
 *
 * @public
 */
export interface WorkPackageDetail extends WorkPackageDto {
  /** Sanitized. */
  descriptionHtml: string;
  accountable?: PrincipalDto;
  /** At most 50. */
  children: LinkedWorkPackageDto[];
  /** `type` is seen from this work package, for example `blocks`. */
  relations: { type: string; other: LinkedWorkPackageDto }[];
  /**
   * The statuses that the workflow allows next, with the current one. Only
   * when `openproject.write.enabled` is on; empty when the bot may not change
   * the work package.
   */
  allowedStatuses?: { id: number; name: string }[];
}

/**
 * A new work package.
 *
 * @public
 */
export interface CreateWorkPackageRequest {
  /**
   * Identifier of the project. Needed when the entity names several, or for a
   * subproject.
   */
  project?: string;
  subject: string;
  /** Markdown */
  description?: string;
  /**
   * Name of a type that the project uses. Default: Task, or what OpenProject
   * chooses when the project has no Task
   */
  type?: string;
  /** YYYY-MM-DD */
  dueDate?: string;
  /** Lets OpenProject notify people. Default: true */
  notify?: boolean;
}

/**
 * The work package that was created.
 *
 * @public
 */
export interface CreateWorkPackageResult {
  id: number;
  /** The work package in OpenProject. */
  url: string;
  /**
   * Whether the person behind the request is accountable for it. Missing when
   * they created it with their own account.
   */
  responsibleSet?: boolean;
}

/**
 * The comment that was added.
 *
 * @public
 */
export interface AddCommentResult {
  activityId: number;
  /** The comment in OpenProject. */
  url: string;
}

/**
 * A work package with its new status.
 *
 * @public
 */
export interface UpdateStatusResult {
  id: number;
  status: string;
}

/**
 * A comment or a change of a work package.
 *
 * @public
 */
export interface ActivityDto {
  id: number;
  user: string;
  /** ISO 8601 */
  createdAt: string;
  /** Sanitized. */
  commentHtml?: string;
  /** One line for each changed field, in the language of the bot account. */
  changes: string[];
}

/**
 * The latest activities, newest first.
 *
 * @public
 */
export interface ActivityPage {
  /** At most 20. */
  items: ActivityDto[];
  total: number;
}

/**
 * How many work packages there are.
 *
 * @public
 */
export interface WorkPackageSummary {
  projects: ProjectDto[];
  /** The statuses that occur, in the order of OpenProject. */
  statuses: (StatusDto & { count: number })[];
  /**
   * Open work packages with a due date in the past. Missing when the saved
   * query of the entity filters by due date itself.
   */
  overdue?: number;
  total: number;
}

/**
 * How far a version is.
 *
 * @public
 */
export interface VersionProgress {
  id: number;
  name: string;
  /** Name of the project that shares the version with this one. */
  sharedBy?: string;
  /** Number of open work packages. */
  open: number;
  /** Number of closed work packages. */
  closed: number;
  /** The version in OpenProject. */
  url: string;
}

/**
 * A catalog entity or an OpenProject project in the tree of an entity.
 *
 * @public
 */
export interface ProjectTreeNode {
  /** Unique in the tree. The lists take it as the parameter `node`. */
  id: string;
  title: string;
  /** Missing for a project that is not in the catalog. */
  entityRef?: string;
  /** Missing for an entity. */
  project?: ProjectDto;
  /** Open work packages of this node and of everything below. */
  open: number;
  /** Those of them with a due date in the past. */
  overdue: number;
  /** There are too many projects for a list of work packages. */
  numbersOnly: boolean;
  children: ProjectTreeNode[];
}

/**
 * The values to filter work packages by.
 *
 * @public
 */
export interface FilterOptions {
  statuses: StatusDto[];
  types: { id: number; name: string }[];
  assignees: PrincipalDto[];
  versions: {
    id: number;
    name: string;
    /** Name of the project that shares the version with this one. */
    sharedBy?: string;
  }[];
}

/**
 * Whether Backstage may act for the user in OpenProject.
 *
 * @public
 */
export interface UserAuthStatus {
  /** `expired`: the user has allowed it, and has to do so again. */
  status: 'connected' | 'expired' | 'not_connected';
  /** The name of the user in OpenProject. Missing when not connected. */
  accountName?: string;
}
