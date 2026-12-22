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

import type { BackstageCredentials } from '@backstage/backend-plugin-api';
import type { CompoundEntityRef } from '@backstage/catalog-model';
import type {
  AddCommentResult,
  CreateWorkPackageRequest,
  CreateWorkPackageResult,
  UpdateStatusResult,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import type { AuthorReader } from './author';
import type { EntityScope, EntityScopeReader } from './scope';
import type { WorkPackageWriter } from './WorkPackageWriter';

/**
 * The writes that the routes and the actions share: checks who the caller is
 * and what the entity gives access to, and then changes OpenProject.
 */
export class WorkPackageWrites {
  constructor(
    private readonly options: {
      authors: AuthorReader;
      scopes: EntityScopeReader;
      writer: WorkPackageWriter;
    },
  ) {}

  async create(
    entityRef: CompoundEntityRef,
    credentials: BackstageCredentials,
    request: CreateWorkPackageRequest & {
      /** Reference of the user that a plugin acts for. */
      responsible?: string;
    },
  ): Promise<CreateWorkPackageResult> {
    const { responsible, ...fields } = request;
    const author = await this.options.authors.read(credentials, responsible);
    const scope = await this.readScope(entityRef, credentials);
    return this.options.writer.create(scope, author, fields);
  }

  async addComment(
    entityRef: CompoundEntityRef,
    credentials: BackstageCredentials,
    id: number,
    request: { comment: string; project?: string },
  ): Promise<AddCommentResult> {
    const author = await this.options.authors.read(credentials);
    const scope = await this.readScope(entityRef, credentials);
    return this.options.writer.addComment(scope, author, id, request);
  }

  async updateStatus(
    entityRef: CompoundEntityRef,
    credentials: BackstageCredentials,
    id: number,
    request: { status: string; project?: string },
  ): Promise<UpdateStatusResult> {
    await this.options.authors.read(credentials);
    const scope = await this.readScope(entityRef, credentials);
    return this.options.writer.updateStatus(scope, id, request);
  }

  /** Writes reach the subprojects without being asked. */
  private readScope(
    entityRef: CompoundEntityRef,
    credentials: BackstageCredentials,
  ): Promise<EntityScope> {
    return this.options.scopes.read(entityRef, credentials, {
      includeSubprojects: true,
    });
  }
}
