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

import { NotFoundError } from '@backstage/errors';
import {
  type ActivityDto,
  type ActivityPage,
  type HalActivity,
  halEmbedded,
  type HalFormattable,
  halLink,
  halLinkId,
  type HalProject,
  type HalWorkPackage,
  type LinkedWorkPackageDto,
  type WorkPackageDetail,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { linkedPrincipal, toProjectDto, toWorkPackageDto } from './dto';
import { cleanHtml } from './html';
import type { OpenProjectSource } from './OpenProjectSource';
import type { EntityScope } from './scope';

const MAX_CHILDREN = 50;
const MAX_ACTIVITIES = 20;
const MAX_COMMENTS = 5;

const notFoundText = (id: number) => `Work package #${id} not found`;

/** A change without the link to a comparison that OpenProject adds. */
const changeText = ({ raw }: HalFormattable): string =>
  (raw ?? '').replace(/\s*\(\/journals\/[^)]*\)$/, '');

/** Reads what the drawer shows of one work package. */
export class WorkPackageDetailReader {
  constructor(
    private readonly source: OpenProjectSource,
    private readonly options: {
      /** Reads the statuses that a caller may set. */
      withAllowedStatuses: boolean;
    },
  ) {}

  /**
   * The identifier of the project of a work package, to find an entity for
   * it. Says nothing about who may read it.
   */
  async getProjectIdentifier(id: number): Promise<string> {
    return (await this.readDetail(id)).project.identifier;
  }

  async getDetail(scope: EntityScope, id: number): Promise<WorkPackageDetail> {
    const detail = await this.readDetail(id);
    // Only the work package itself tells its project. One outside the scope
    // looks the same as one that does not exist.
    const projects = await this.source.getProjectsOf(scope);
    if (!projects.some(project => project.id === detail.project.id)) {
      throw new NotFoundError(notFoundText(id));
    }
    return detail;
  }

  async getActivities(scope: EntityScope, id: number): Promise<ActivityPage> {
    await this.getDetail(scope, id);
    return this.source.cached(
      `activities:${await this.source.versionedWorkPackage(id)}`,
      () => this.loadActivities(id),
      notFoundText(id),
    );
  }

  /** The latest comments, newest first, without the changes. */
  async getComments(scope: EntityScope, id: number): Promise<ActivityDto[]> {
    await this.getDetail(scope, id);
    return this.source.cached(
      `comments:${await this.source.versionedWorkPackage(id)}`,
      async () => {
        const activities = await this.source.client.listActivities(id);
        return this.toActivityDtos(
          activities
            .filter(item => !item.internal && Boolean(item.comment?.raw))
            .slice(-MAX_COMMENTS),
        );
      },
      notFoundText(id),
    );
  }

  private async readDetail(id: number): Promise<WorkPackageDetail> {
    return this.source.cached(
      `detail:${await this.source.versionedWorkPackage(id)}`,
      () => this.loadDetail(id),
      notFoundText(id),
    );
  }

  private async loadDetail(id: number): Promise<WorkPackageDetail> {
    const { client, instance } = this.source;
    // Alone and first: OpenProject answers 404 here for one that the account
    // cannot see, but 400 to a filter with its id.
    const workPackage = await client.getWorkPackage(id);
    const [statuses, childPage, relations, allowed] = await Promise.all([
      this.source.getStatuses(),
      client.listWorkPackages({
        filters: [{ field: 'parent', operator: '=', values: [String(id)] }],
        sortBy: [['id', 'asc']],
        includeSubprojects: true,
        pageSize: MAX_CHILDREN,
      }),
      client.listRelations(id),
      this.options.withAllowedStatuses
        ? this.readAllowedStatuses(workPackage)
        : undefined,
    ]);
    const project = halEmbedded<HalProject>(workPackage, 'project');
    if (!project) throw new Error(`Work package ${id} has no project`);

    const related = relations.flatMap(relation => {
      const from = halLink(relation, 'from');
      const to = halLink(relation, 'to');
      const isFrom = halLinkId(from) === id;
      const other = isFrom ? to : from;
      const otherId = halLinkId(other);
      if (otherId === undefined) return [];
      return [
        {
          type: isFrom ? relation.type : relation.reverseType,
          other: { id: otherId, subject: other?.title },
        },
      ];
    });
    const statusById = await this.readStatuses(
      related.map(({ other }) => other.id),
    );

    return {
      ...toWorkPackageDto(workPackage, {
        baseUrl: instance.baseUrl,
        projects: [toProjectDto(instance.baseUrl, project)],
        statuses,
      }),
      descriptionHtml: cleanHtml(
        workPackage.description?.html ?? '',
        instance.baseUrl,
      ),
      accountable: linkedPrincipal(workPackage, 'responsible'),
      children: childPage._embedded.elements.map(
        (child): LinkedWorkPackageDto => ({
          id: child.id,
          subject: child.subject,
          status: halLink(child, 'status')?.title,
        }),
      ),
      relations: related.map(({ type, other }) => ({
        type,
        other: { ...other, status: statusById.get(other.id) },
      })),
      allowedStatuses: allowed,
    };
  }

  private async readAllowedStatuses(
    workPackage: HalWorkPackage,
  ): Promise<{ id: number; name: string }[]> {
    // The link is only there when the account may change the work package.
    if (!halLink(workPackage, 'updateImmediately')) return [];
    const statuses = await this.source.client.listAllowedStatuses(
      workPackage.id,
      workPackage.lockVersion,
    );
    return statuses.map(({ id, name }) => ({ id, name }));
  }

  /** A relation tells the subject of the other work package only. */
  private async readStatuses(
    ids: number[],
  ): Promise<Map<number, string | undefined>> {
    if (ids.length === 0) return new Map();
    const page = await this.source.client.listWorkPackages({
      filters: [{ field: 'id', operator: '=', values: ids.map(String) }],
      includeSubprojects: true,
      pageSize: ids.length,
    });
    return new Map(
      page._embedded.elements.map(item => [
        item.id,
        halLink(item, 'status')?.title,
      ]),
    );
  }

  private async loadActivities(id: number): Promise<ActivityPage> {
    const isShown = ({ internal, comment, details }: HalActivity) =>
      // Internal comments are not for everyone who may see the work package.
      !internal && (Boolean(comment?.raw) || details.length > 0);
    const activities = (await this.source.client.listActivities(id)).filter(
      isShown,
    );
    return {
      items: await this.toActivityDtos(activities.slice(-MAX_ACTIVITIES)),
      total: activities.length,
    };
  }

  /** Turns activities around: OpenProject has the oldest first. */
  private async toActivityDtos(
    activities: HalActivity[],
  ): Promise<ActivityDto[]> {
    const { baseUrl } = this.source.instance;
    const authorId = (item: HalActivity) => halLinkId(halLink(item, 'user'));
    const names = new Map(
      await Promise.all(
        [...new Set(activities.map(authorId))].map(
          async userId =>
            [
              userId,
              userId === undefined
                ? undefined
                : await this.source.getUserName(userId),
            ] as const,
        ),
      ),
    );
    return activities.reverse().map(item => {
      const comment = item.comment?.raw ? item.comment.html : undefined;
      return {
        id: item.id,
        user: names.get(authorId(item)) ?? 'Unknown user',
        createdAt: item.createdAt,
        commentHtml: comment && cleanHtml(comment, baseUrl),
        changes: item.details.map(changeText),
      };
    });
  }
}
