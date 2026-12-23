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

import type {
  AuthService,
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import type { Entity } from '@backstage/catalog-model';
import { toError } from '@backstage/errors';
import { CATALOG_FILTER_EXISTS } from '@backstage/catalog-client';
import type {
  CatalogService,
  DeferredEntity,
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import type { EventsService } from '@backstage/plugin-events-node';
import {
  type HalProject,
  isOpenProjectResource,
  OPENPROJECT_WEBHOOK_TOPIC,
  openProjectAnnotations,
  type OpenProjectClient,
  type OpenProjectConfig,
  type OpenProjectProjectEvent,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { projectEntityRef } from './projectEntityRef';
import type { ProviderConfig } from './providerConfig';
import { selectProjects, type SelectedProject } from './selectProjects';
import { ownerFromStructure } from './structureOwners';
import { toResourceEntity } from './toResourceEntity';
import { trackedProjects } from './trackedProjects';
import { findTrackingSystems } from './trackingSystems';

const PAGE_SIZE = 100;

/** Imports the projects that the bot can see as Resource entities. */
export class OpenProjectEntityProvider implements EntityProvider {
  private readonly auth: AuthService;
  private readonly catalog: CatalogService;
  private readonly client: OpenProjectClient;
  private readonly config: ProviderConfig;
  private readonly events: EventsService;
  private readonly logger: LoggerService;
  private readonly openProject: OpenProjectConfig;
  private readonly taskRunner: SchedulerServiceTaskRunner;

  constructor(options: {
    auth: AuthService;
    catalog: CatalogService;
    client: OpenProjectClient;
    config: ProviderConfig;
    events: EventsService;
    logger: LoggerService;
    openProject: OpenProjectConfig;
    taskRunner: SchedulerServiceTaskRunner;
  }) {
    this.auth = options.auth;
    this.catalog = options.catalog;
    this.client = options.client;
    this.config = options.config;
    this.events = options.events;
    this.logger = options.logger;
    this.openProject = options.openProject;
    this.taskRunner = options.taskRunner;
  }

  getProviderName(): string {
    return `openproject-provider:${this.config.instanceName}`;
  }

  async connect(connection: EntityProviderConnection): Promise<void> {
    await this.taskRunner.run({
      id: `${this.getProviderName()}:refresh`,
      fn: async () => {
        try {
          await this.refresh(connection);
        } catch (error) {
          this.logger.error(
            'The OpenProject projects were not imported; the catalog keeps the ones it has',
            toError(error),
          );
        }
      },
    });
    await this.events.subscribe({
      id: this.getProviderName(),
      topics: [OPENPROJECT_WEBHOOK_TOPIC],
      onEvent: async ({ eventPayload }) => {
        const { instance, projectId } = eventPayload as OpenProjectProjectEvent;
        if (instance !== this.config.instanceName) return;
        try {
          await this.refreshProject(connection, projectId);
        } catch (error) {
          this.logger.error(
            `The change of the OpenProject project ${projectId} was not imported; the next full import brings it`,
            toError(error),
          );
        }
      },
    });
  }

  /** Replaces all projects in the catalog with the current ones. */
  async refresh(connection: EntityProviderConnection): Promise<void> {
    const projects = await this.listProjects();
    this.warnAboutUnknownProjects(projects);
    const selected = selectProjects(projects, this.config);
    this.checkStructure(selected);

    const entities = await this.toEntities(selected);
    await connection.applyMutation({
      type: 'full',
      entities: entities.map(entity => this.toDeferred(entity)),
    });
    this.logger.info(
      `Imported ${entities.length} of ${projects.length} OpenProject projects`,
    );
  }

  /** Adds, changes or removes the entity of one project. */
  async refreshProject(
    connection: EntityProviderConnection,
    projectId: number,
  ): Promise<void> {
    // The others decide about its parent, its owner and whether it counts.
    const projects = await this.listProjects();
    const project = projects.find(({ id }) => id === projectId);
    // Not one of the bot. A full import removes what it no longer sees.
    if (!project) return;

    const selected = selectProjects(projects, this.config).filter(
      item => item.project.id === projectId,
    );
    this.checkStructure(selected);
    const [entity] = await this.toEntities(selected);
    await connection.applyMutation({
      type: 'delta',
      added: entity ? [this.toDeferred(entity)] : [],
      removed: entity
        ? []
        : [
            {
              entityRef: projectEntityRef(
                project.identifier,
                this.config.namespace,
              ),
              locationKey: this.getProviderName(),
            },
          ],
    });
  }

  private toDeferred(entity: Entity): DeferredEntity {
    return { entity, locationKey: this.getProviderName() };
  }

  private async toEntities(selected: SelectedProject[]): Promise<Entity[]> {
    const owners = await this.readStructureOwners(selected);
    const systems = this.config.fillSpecSystem
      ? await this.readTrackingSystems()
      : undefined;

    const { owners: ownOwners, defaultOwner } = this.config;
    return selected.map(({ project, parent, structureEntity }) =>
      toResourceEntity(project, {
        baseUrl: this.openProject.instance.baseUrl,
        instanceName: this.config.instanceName,
        annotations: openProjectAnnotations(this.openProject.annotationPrefix),
        namespace: this.config.namespace,
        includeDescription: this.config.includeDescription,
        parent,
        owner:
          ownOwners.get(project.identifier) ??
          owners.get(structureEntity) ??
          defaultOwner,
        system: systems?.get(project.identifier),
      }),
    );
  }

  private async listProjects(): Promise<HalProject[]> {
    const projects: HalProject[] = [];
    for (let offset = 1; ; offset++) {
      const page = await this.client.listProjects({
        // Archived ones too, which only an administrator can see.
        filters: [],
        sortBy: [['id', 'asc']],
        offset,
        pageSize: PAGE_SIZE,
      });
      projects.push(...page._embedded.elements);
      if (page.count === 0 || projects.length >= page.total) return projects;
    }
  }

  /** A name in the configuration only works for a project the bot can see. */
  private warnAboutUnknownProjects(projects: HalProject[]) {
    const { filter, structure, owners } = this.config;
    const known = new Set(projects.map(({ identifier }) => identifier));
    const unknown = [
      ...filter.exclude,
      ...filter.subtreeOf,
      ...structure.keys(),
      ...owners.keys(),
    ].filter(identifier => !known.has(identifier));
    if (unknown.length > 0) {
      this.logger.warn(
        `The bot sees no OpenProject project with the identifier ${[
          ...new Set(unknown),
        ].join(', ')}, which the configuration names; is it a member?`,
      );
    }
  }

  private checkStructure(selected: SelectedProject[]) {
    const own = new Set(
      selected.map(({ project }) =>
        projectEntityRef(project.identifier, this.config.namespace),
      ),
    );
    const wrong = [...this.config.structure.values()].find(ref => own.has(ref));
    if (wrong) {
      throw new Error(
        `structure names ${wrong}, which is the entity of an OpenProject project`,
      );
    }
  }

  /** From an entity in `structure` to the owner it stands for. */
  private async readStructureOwners(
    selected: SelectedProject[],
  ): Promise<Map<string | undefined, string>> {
    const refs = [
      ...new Set(
        selected.flatMap(({ structureEntity }) => structureEntity ?? []),
      ),
    ];
    if (refs.length === 0) return new Map();
    const { items } = await this.catalog.getEntitiesByRefs(
      { entityRefs: refs },
      { credentials: await this.auth.getOwnServiceCredentials() },
    );
    return new Map(
      refs.flatMap((ref, index) => {
        const entity = items[index];
        const owner = entity && ownerFromStructure(entity);
        if (!owner) {
          this.logger.warn(
            `structure names ${ref}, which ${
              entity ? 'has no owner' : 'is not in the catalog'
            }; the projects below get the default owner`,
          );
          return [];
        }
        return [[ref, owner] as const];
      }),
    );
  }

  private async readTrackingSystems(): Promise<Map<string, string>> {
    const { annotationPrefix } = this.openProject;
    const { project } = openProjectAnnotations(annotationPrefix);
    const { items } = await this.catalog.getEntities(
      {
        filter: { [`metadata.annotations.${project}`]: CATALOG_FILTER_EXISTS },
      },
      { credentials: await this.auth.getOwnServiceCredentials() },
    );
    return findTrackingSystems(
      items.filter((entity: Entity) => !isOpenProjectResource(entity)),
      entity => trackedProjects(entity, this.openProject),
    );
  }
}
