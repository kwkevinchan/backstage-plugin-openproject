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
import type { HalProject } from '@kwkevinchan/backstage-plugin-openproject-common';
import type { AuthorReader } from './author';
import { toProjectDto } from './dto';
import { toWriteError } from './errors';
import type { OpenProjectSource } from './OpenProjectSource';

/**
 * Creates projects for other plugins. Not for users: there is no entity yet
 * whose permissions could tell who may do it.
 */
export class ProjectCreator {
  constructor(
    private readonly source: OpenProjectSource,
    private readonly authors: AuthorReader,
  ) {}

  async create(
    credentials: BackstageCredentials,
    request: {
      name: string;
      identifier: string;
      description?: string;
      /** Identifier of the project above it. */
      parent?: string;
    },
  ): Promise<{ id: number; identifier: string; url: string }> {
    this.authors.checkCalledByPlugin(credentials);

    const { parent, ...fields } = request;
    const parents =
      parent === undefined ? [] : await this.source.getProjects([parent]);
    const { client, instance, logger } = this.source;
    let created: HalProject;
    try {
      created = await client.createProject({
        ...fields,
        parentId: parents[0]?.id,
      });
    } catch (error) {
      throw toWriteError(error, logger);
    }
    const { id, identifier, url } = toProjectDto(instance.baseUrl, created);
    await this.source.markProjectEdited({ id, identifier });
    return { id, identifier, url };
  }
}
