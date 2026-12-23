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

import { Readable } from 'node:stream';
import type { AuthService, LoggerService } from '@backstage/backend-plugin-api';
import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { toError } from '@backstage/errors';
import { catalogEntityReadPermission } from '@backstage/plugin-catalog-common/alpha';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import type {
  DocumentCollatorFactory,
  IndexableDocument,
} from '@backstage/plugin-search-common';
import {
  halLink,
  halLinkId,
  type HalWorkPackage,
  isOpenProjectResource,
  OPENPROJECT_RESOURCE_TYPE,
  type OpenProjectClient,
  type OpenProjectConfig,
  type OpenProjectFilter,
  readOpenProjectEntityRef,
} from '@kwkevinchan/backstage-plugin-openproject-common';

const PAGE_SIZE = 200;
/** The filter for the projects is a part of the address. */
const PROJECTS_PER_REQUEST = 50;

/** A project that is in the catalog. */
interface IndexedProject {
  name: string;
  /** Reference of its Resource. */
  entityRef: string;
}

/** The page of the project, with the work package opened. */
function locationOf(entityRef: string, id: number): string {
  const { kind, namespace, name } = parseEntityRef(entityRef);
  const path = [namespace, kind, name].map(encodeURIComponent).join('/');
  return `/catalog/${path}/openproject?wp=${id}`;
}

/**
 * Collects the work packages for the search. Who may read the Resource of a
 * project in the catalog finds its work packages. Those of a project that is
 * not in the catalog have nobody to ask, so they are left out.
 */
export class WorkPackageCollatorFactory implements DocumentCollatorFactory {
  readonly type = 'openproject';
  readonly visibilityPermission = catalogEntityReadPermission;

  constructor(
    private readonly options: {
      auth: AuthService;
      catalog: CatalogService;
      client: OpenProjectClient;
      config: OpenProjectConfig;
      logger: LoggerService;
    },
  ) {}

  async getCollator(): Promise<Readable> {
    return Readable.from(this.collect());
  }

  private async *collect(): AsyncGenerator<IndexableDocument> {
    const { config, logger } = this.options;
    const days = String(config.search.closedWithinDays);
    const projects = await this.readProjects();
    const ids = [...projects.keys()];

    let count = 0;
    for (let start = 0; start < ids.length; start += PROJECTS_PER_REQUEST) {
      const project: OpenProjectFilter = {
        field: 'project',
        operator: '=',
        values: ids.slice(start, start + PROJECTS_PER_REQUEST).map(String),
      };
      const open: OpenProjectFilter = { field: 'status', operator: 'o' };
      const closed: OpenProjectFilter = { field: 'status', operator: 'c' };
      // OpenProject does not tell when a work package was closed. The last
      // change is never before that, so none is missing.
      const recent: OpenProjectFilter = {
        field: 'updatedAt',
        operator: '>t-',
        values: [days],
      };
      for (const filters of [
        [project, open],
        [project, closed, recent],
      ]) {
        for await (const workPackage of this.readAll(filters)) {
          const document = this.toDocument(workPackage, projects);
          if (!document) continue;
          count++;
          yield document;
        }
      }
    }
    logger.info(
      `Collected ${count} work packages of ${projects.size} OpenProject projects for the search`,
    );
  }

  /** The projects in the catalog, by their id in OpenProject. */
  private async readProjects(): Promise<Map<number, IndexedProject>> {
    const { auth, catalog, client, config, logger } = this.options;
    const { items } = await catalog.getEntities(
      {
        filter: { kind: 'Resource', 'spec.type': OPENPROJECT_RESOURCE_TYPE },
        fields: ['kind', 'metadata', 'spec.type'],
      },
      { credentials: await auth.getOwnServiceCredentials() },
    );
    const refs = new Map<string, string>();
    for (const entity of items.filter(isOpenProjectResource)) {
      const entityRef = stringifyEntityRef(entity);
      try {
        const ref = readOpenProjectEntityRef(entity, config.annotationPrefix);
        if ((ref?.instance ?? config.instance.name) !== config.instance.name) {
          continue;
        }
        ref?.projects.forEach(item => refs.set(item, entityRef));
      } catch (error) {
        logger.warn(
          `${entityRef} is left out of the search: ${toError(error).message}`,
        );
      }
    }

    const projects = new Map<number, IndexedProject>();
    for (let offset = 1, read = 0; ; offset++) {
      const page = await client.listProjects({
        // An administrator sees the archived ones too, but no list of work
        // packages takes them.
        filters: [{ field: 'active', operator: '=', values: ['t'] }],
        sortBy: [['id', 'asc']],
        offset,
        pageSize: PAGE_SIZE,
      });
      for (const { id, identifier, name } of page._embedded.elements) {
        const entityRef = refs.get(identifier);
        if (entityRef) projects.set(id, { name, entityRef });
      }
      read += page.count;
      if (page.count === 0 || read >= page.total) return projects;
    }
  }

  private async *readAll(
    filters: OpenProjectFilter[],
  ): AsyncGenerator<HalWorkPackage> {
    for (let offset = 1, read = 0; ; offset++) {
      const page = await this.options.client.listWorkPackages({
        filters,
        // New ones come last and do not move the pages. One that is closed
        // during the run does; the next run finds what this one missed.
        sortBy: [['id', 'asc']],
        includeSubprojects: false,
        offset,
        pageSize: PAGE_SIZE,
      });
      yield* page._embedded.elements;
      read += page.count;
      if (page.count === 0 || read >= page.total) return;
    }
  }

  private toDocument(
    workPackage: HalWorkPackage,
    projects: Map<number, IndexedProject>,
  ): IndexableDocument | undefined {
    const { id, subject } = workPackage;
    const projectId = halLinkId(halLink(workPackage, 'project'));
    const project =
      projectId === undefined ? undefined : projects.get(projectId);
    if (!project) return undefined;
    return {
      title: `#${id} ${subject}`,
      // The ways to write the number, then what the result shows.
      text: [
        `OP#${id}`,
        halLink(workPackage, 'type')?.title,
        halLink(workPackage, 'status')?.title,
        project.name,
      ]
        .filter(Boolean)
        .join(' · '),
      location: locationOf(project.entityRef, id),
      authorization: { resourceRef: project.entityRef },
    };
  }
}
