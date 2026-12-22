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
  type ActivityPage,
  type HalActivity,
  halEmbedded,
  type HalFormattable,
  halLink,
  halLinkId,
  type HalProject,
  type LinkedWorkPackageDto,
  type WorkPackageDetail,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { linkedPrincipal, toProjectDto, toWorkPackageDto } from './dto';
import { cleanHtml } from './html';
import type { OpenProjectSource } from './OpenProjectSource';
import type { EntityScope } from './scope';

const MAX_CHILDREN = 50;
const MAX_ACTIVITIES = 20;

const notFoundText = (id: number) => `Work package #${id} not found`;

/** A change without the link to a comparison that OpenProject adds. */
const changeText = ({ raw }: HalFormattable): string =>
  (raw ?? '').replace(/\s*\(\/journals\/[^)]*\)$/, '');

/** Reads what the drawer shows of one work package. */
export class WorkPackageDetailReader {
  constructor(private readonly source: OpenProjectSource) {}

  async getDetail(scope: EntityScope, id: number): Promise<WorkPackageDetail> {
    const detail = await this.source.cached(
      `detail:${id}`,
      () => this.loadDetail(id),
      notFoundText(id),
    );
    // Only the work package itself tells its project. One outside the scope
    // looks the same as one that does not exist.
    const projects = await this.source.getProjects(scope.projects);
    if (!projects.some(project => project.id === detail.project.id)) {
      throw new NotFoundError(notFoundText(id));
    }
    return detail;
  }

  async getActivities(scope: EntityScope, id: number): Promise<ActivityPage> {
    await this.getDetail(scope, id);
    return this.source.cached(
      `activities:${id}`,
      () => this.loadActivities(id),
      notFoundText(id),
    );
  }

  private async loadDetail(id: number): Promise<WorkPackageDetail> {
    const { client, instance } = this.source;
    // Alone and first: OpenProject answers 404 here for one that the bot
    // cannot see, but 400 to a filter with its id.
    const workPackage = await client.getWorkPackage(id);
    const [statuses, childPage, relations] = await Promise.all([
      this.source.getStatuses(),
      client.listWorkPackages({
        filters: [{ field: 'parent', operator: '=', values: [String(id)] }],
        sortBy: [['id', 'asc']],
        includeSubprojects: true,
        pageSize: MAX_CHILDREN,
      }),
      client.listRelations(id),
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
    };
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
    const { client, instance } = this.source;
    const isShown = ({ internal, comment, details }: HalActivity) =>
      // Internal comments are not for everyone who may see the work package.
      !internal && (Boolean(comment?.raw) || details.length > 0);
    const activities = (await client.listActivities(id)).filter(isShown);
    const latest = activities.slice(-MAX_ACTIVITIES).reverse();

    const authorId = (item: HalActivity) => halLinkId(halLink(item, 'user'));
    const names = new Map(
      await Promise.all(
        [...new Set(latest.map(authorId))].map(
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

    return {
      items: latest.map(item => {
        const comment = item.comment?.raw ? item.comment.html : undefined;
        return {
          id: item.id,
          user: names.get(authorId(item)) ?? 'Unknown user',
          createdAt: item.createdAt,
          commentHtml: comment && cleanHtml(comment, instance.baseUrl),
          changes: item.details.map(changeText),
        };
      }),
      total: activities.length,
    };
  }
}
