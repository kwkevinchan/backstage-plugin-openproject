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

import { InputError, NotFoundError } from '@backstage/errors';
import {
  type AddCommentResult,
  type CreateWorkPackageRequest,
  type CreateWorkPackageResult,
  halLink,
  halLinkId,
  type HalWorkPackage,
  OpenProjectApiError,
  type OpenProjectWorkPackageInput,
  type ProjectDto,
  type UpdateStatusResult,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import type { Author } from './author';
import { workPackageUrl } from './dto';
import { toUpstreamError } from './errors';
import type { OpenProjectSource } from './OpenProjectSource';
import type { EntityScope } from './scope';
import type { WorkPackageDetailReader } from './WorkPackageDetailReader';

const DEFAULT_TYPE = 'Task';

const namesOf = (items: { name: string }[]) =>
  items.map(({ name }) => name).join(', ');

const findByName = <T extends { name: string }>(items: T[], name: string) =>
  items.find(
    item =>
      item.name.toLocaleLowerCase('en-US') === name.toLocaleLowerCase('en-US'),
  );

/** Keeps a name from becoming formatting or a mention. */
const escapeMarkdown = (text: string): string =>
  text.replace(/\s+/g, ' ').replace(/[\\`*_{}[\]<>()#@!|~]/g, '\\$&');

/** Changes work packages with the account of the bot. */
export class WorkPackageWriter {
  constructor(
    private readonly source: OpenProjectSource,
    private readonly details: WorkPackageDetailReader,
  ) {}

  async create(
    scope: EntityScope,
    author: Author,
    request: CreateWorkPackageRequest,
  ): Promise<CreateWorkPackageResult> {
    const project = await this.projectFor(scope, request.project);
    const [typeId, responsibleId] = await this.explain(() =>
      Promise.all([
        this.findType(project, request.type ?? DEFAULT_TYPE),
        this.findMember(project, author.email),
      ]),
    );
    const input: OpenProjectWorkPackageInput = {
      subject: request.subject,
      description: [
        request.description?.trim(),
        `_Created by ${escapeMarkdown(author.label)} through Backstage._`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      dueDate: request.dueDate,
      typeId,
      responsibleId,
    };

    const { created, responsibleSet } = await this.explain(() =>
      this.createWithResponsible(project.id, input, request.notify ?? true),
    );
    await this.source.markProjectChanged(project.id);
    return {
      id: created.id,
      url: workPackageUrl(this.source.instance.baseUrl, created.id),
      responsibleSet,
    };
  }

  async addComment(
    scope: EntityScope,
    id: number,
    request: { comment: string; project?: string },
  ): Promise<AddCommentResult> {
    const { project } = await this.details.getDetail(
      this.narrow(scope, request.project),
      id,
    );
    const activity = await this.explain(() =>
      this.source.client.addComment(id, request.comment, { notify: true }),
    );
    await this.source.markWorkPackageChanged(id, project.id);
    return {
      activityId: activity.id,
      url: `${workPackageUrl(
        this.source.instance.baseUrl,
        id,
      )}/activity#comment-${activity.id}`,
    };
  }

  async updateStatus(
    scope: EntityScope,
    id: number,
    request: { status: string; project?: string },
  ): Promise<UpdateStatusResult> {
    const { project } = await this.details.getDetail(
      this.narrow(scope, request.project),
      id,
    );
    const { client } = this.source;
    const updated = await this.explain(async () => {
      // Not from the cache: the version has to be the current one.
      const { lockVersion } = await client.getWorkPackage(id);
      const allowed = await client.listAllowedStatuses(id, lockVersion);
      const status = findByName(allowed, request.status);
      if (!status) {
        throw new InputError(
          `Work package #${id} cannot get the status '${
            request.status
          }'. Possible now: ${namesOf(allowed) || 'none'}`,
        );
      }
      return client.updateWorkPackage(
        id,
        lockVersion,
        { statusId: status.id },
        { notify: true },
      );
    });
    await this.source.markWorkPackageChanged(id, project.id);
    return { id, status: halLink(updated, 'status')?.title ?? request.status };
  }

  /** The project to create in. */
  private async projectFor(
    scope: EntityScope,
    identifier: string | undefined,
  ): Promise<ProjectDto> {
    if (identifier === undefined && scope.ownProjects.length > 1) {
      throw new InputError(
        `The entity has several projects; name one of ${scope.ownProjects.join(
          ', ',
        )}`,
      );
    }
    const [project] = await this.source.getProjects(
      this.narrow(scope, identifier ?? scope.ownProjects[0]).projects,
    );
    return project;
  }

  /** Limits the scope to one of its projects. */
  private narrow(scope: EntityScope, project: string | undefined): EntityScope {
    if (project === undefined) return scope;
    if (!scope.projects.includes(project)) {
      throw new NotFoundError(`Project '${project}' not found`);
    }
    return { ...scope, projects: [project] };
  }

  /** OpenProject takes an unknown type without an error. */
  private async findType(project: ProjectDto, name: string): Promise<number> {
    const types = await this.source.client.listTypes(project.id);
    const type = findByName(types, name);
    if (!type) {
      throw new InputError(
        `Project '${
          project.identifier
        }' does not use the type '${name}'. It has: ${namesOf(types)}`,
      );
    }
    return type.id;
  }

  /** Only a certain match counts: the search finds parts of an address too. */
  private async findMember(
    project: ProjectDto,
    email: string | undefined,
  ): Promise<number | undefined> {
    if (!email) return undefined;
    const wanted = email.toLocaleLowerCase('en-US');
    const members = await this.source.client.findProjectMembers(
      project.id,
      email,
    );
    const matches = members.filter(
      member =>
        member._type === 'User' &&
        member.email?.toLocaleLowerCase('en-US') === wanted,
    );
    return matches.length === 1 ? matches[0].id : undefined;
  }

  /** A member can still have a role that cannot be accountable. */
  private async createWithResponsible(
    projectId: number,
    input: OpenProjectWorkPackageInput,
    notify: boolean,
  ): Promise<{ created: HalWorkPackage; responsibleSet: boolean }> {
    const { client } = this.source;
    const create = async (fields: OpenProjectWorkPackageInput) => {
      const created = await client.createWorkPackage(projectId, fields, {
        notify,
      });
      return {
        created,
        responsibleSet:
          halLinkId(halLink(created, 'responsible')) !== undefined,
      };
    };
    try {
      return await create(input);
    } catch (error) {
      if (
        error instanceof OpenProjectApiError &&
        error.attributes.includes('responsible')
      ) {
        return create({ ...input, responsibleId: undefined });
      }
      throw error;
    }
  }

  /** Turns an error of OpenProject into one for the caller. */
  private async explain<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (!(error instanceof OpenProjectApiError)) throw error;
      throw toUpstreamError(error, {
        notFound: 'Not found in OpenProject',
        logger: this.source.logger,
      });
    }
  }
}
