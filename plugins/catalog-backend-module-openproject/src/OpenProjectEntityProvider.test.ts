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

import { mockServices } from '@backstage/backend-test-utils';
import type { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import type { JsonObject } from '@backstage/types';
import type { EventsServiceSubscribeOptions } from '@backstage/plugin-events-node';
import type { EntityProviderConnection } from '@backstage/plugin-catalog-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import {
  type HalProject,
  type OpenProjectClient,
  type OpenProjectListOptions,
  type OpenProjectProjectEvent,
  readOpenProjectConfig,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { projectsOf } from './__testUtils__/projects';
import { OpenProjectEntityProvider } from './OpenProjectEntityProvider';
import { readProviderConfig } from './providerConfig';

const entity = (
  kind: string,
  name: string,
  spec: JsonObject = {},
  annotations: Record<string, string> = {},
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name, namespace: 'default', annotations },
  spec,
});

function setup(options: {
  projects: HalProject[];
  provider?: JsonObject;
  catalog?: Entity[];
}) {
  const config = new ConfigReader({
    openproject: {
      instances: [{ baseUrl: 'https://op.example.com', token: 'x' }],
    },
    catalog: {
      providers: {
        openproject: {
          default: { defaultOwner: 'nobody', ...options.provider },
        },
      },
    },
  });
  const listProjects = jest.fn(
    async ({ offset = 1, pageSize = 20 }: OpenProjectListOptions) => {
      const elements = options.projects.slice(
        (offset - 1) * pageSize,
        offset * pageSize,
      );
      return {
        total: options.projects.length,
        count: elements.length,
        _embedded: { elements },
      };
    },
  );
  const logger = mockServices.logger.mock();
  const run = jest.fn();
  const subscribe = jest.fn<Promise<void>, [EventsServiceSubscribeOptions]>();
  const provider = new OpenProjectEntityProvider({
    auth: mockServices.auth(),
    catalog: catalogServiceMock({ entities: options.catalog }),
    client: { listProjects } as unknown as OpenProjectClient,
    config: readProviderConfig(config, 'default')!,
    events: { subscribe, publish: jest.fn() },
    logger,
    openProject: readOpenProjectConfig(config),
    taskRunner: { run },
  });
  const applyMutation = jest.fn();
  const connection: EntityProviderConnection = {
    applyMutation,
    refresh: jest.fn(),
  };
  return {
    applyMutation,
    connection,
    listProjects,
    logger,
    provider,
    run,
    /** Connects, and hands over an event of the webhook. */
    sendEvent: async (event: OpenProjectProjectEvent) => {
      await provider.connect(connection);
      const [{ topics, onEvent }] = subscribe.mock.calls[0];
      expect(topics).toEqual(['openproject.webhook']);
      await onEvent({ topic: topics[0], eventPayload: event });
    },
    refresh: async (): Promise<Entity[]> => {
      await provider.refresh(connection);
      const [mutation] = applyMutation.mock.lastCall!;
      expect(mutation.type).toBe('full');
      return mutation.entities.map((item: { entity: Entity }) => item.entity);
    },
  };
}

const ownersOf = (entities: Entity[]) =>
  Object.fromEntries(
    entities.map(({ metadata, spec }) => [metadata.name, spec!.owner]),
  );

describe('OpenProjectEntityProvider', () => {
  it('makes a Resource of every project', async () => {
    const { refresh } = setup({
      projects: projectsOf('payments', 'payments/api'),
    });

    expect((await refresh())[1]).toEqual({
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Resource',
      metadata: {
        name: 'api',
        namespace: 'default',
        title: 'API',
        description: 'About api',
        annotations: {
          'backstage.io/managed-by-location':
            'url:https://op.example.com/projects/api',
          'backstage.io/managed-by-origin-location':
            'url:https://op.example.com/projects/api',
          'openproject.org/instance': 'default',
          'openproject.org/project': 'api',
          'openproject.org/parent-project': 'payments',
        },
        links: [
          {
            url: 'https://op.example.com/projects/api',
            title: 'Open in OpenProject',
          },
        ],
      },
      spec: { type: 'openproject-project', owner: 'group:default/nobody' },
    });
  });

  it('can leave out the description', async () => {
    const { refresh } = setup({
      projects: projectsOf('payments'),
      provider: { includeDescription: false },
    });

    expect((await refresh())[0].metadata.description).toBeUndefined();
  });

  it('reads all pages', async () => {
    const names = Array.from({ length: 230 }, (_, index) => `p${index}`);
    const { refresh, listProjects } = setup({ projects: projectsOf(...names) });

    expect(await refresh()).toHaveLength(230);
    expect(listProjects).toHaveBeenCalledTimes(3);
  });

  it('gets owners from the configuration, the structure and the default', async () => {
    const { refresh, logger } = setup({
      projects: projectsOf(
        'dev',
        'dev/shop',
        'dev/shop/api',
        'dev/legacy',
        'dev/old',
        'lost',
        'lost/part',
        'free',
      ),
      provider: {
        structure: [
          { project: 'dev', entity: 'group:default/dev' },
          { project: 'shop', entity: 'system:default/shop' },
          { project: 'lost', entity: 'group:default/gone' },
        ],
        owners: { legacy: 'user:default/dana' },
      },
      catalog: [
        entity('Group', 'dev'),
        entity('System', 'shop', { owner: 'shop-team' }),
      ],
    });

    expect(ownersOf(await refresh())).toEqual({
      api: 'group:default/shop-team',
      legacy: 'user:default/dana',
      old: 'group:default/dev',
      part: 'group:default/nobody',
      free: 'group:default/nobody',
    });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining(
        'group:default/gone, which is not in the catalog',
      ),
    );
  });

  it('warns about projects in the configuration that the bot cannot see', async () => {
    const { refresh, logger } = setup({
      projects: projectsOf('a'),
      provider: { filter: { exclude: ['secret'] } },
    });
    await refresh();

    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('identifier secret'),
    );
  });

  it.each([
    ['one of its own entities', 'resource:default/api', []],
    [
      'the entity of a project of another provider',
      'resource:other/api',
      [
        {
          ...entity('Resource', 'api', { type: 'openproject-project' }),
          metadata: { name: 'api', namespace: 'other' },
        },
      ],
    ],
  ])('stops when the structure names %s', async (_name, ref, catalog) => {
    const { provider, connection, applyMutation } = setup({
      projects: projectsOf('dev', 'dev/api'),
      provider: { structure: [{ project: 'dev', entity: ref }] },
      catalog,
    });

    await expect(provider.refresh(connection)).rejects.toThrow(
      `structure names ${ref}, which is the entity of an OpenProject project`,
    );
    expect(applyMutation).not.toHaveBeenCalled();
  });

  it('keeps the entities when OpenProject does not answer', async () => {
    const { provider, connection, applyMutation, listProjects, logger, run } =
      setup({ projects: [] });
    listProjects.mockRejectedValue(new Error('down'));

    await provider.connect(connection);
    await run.mock.lastCall![0].fn();

    expect(applyMutation).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('were not imported'),
      expect.objectContaining({ message: 'down' }),
    );
  });

  describe('the System of a project', () => {
    const catalog = [
      entity(
        'Component',
        'one',
        { system: 'shop' },
        { 'openproject.org/project': 'api,web' },
      ),
      entity('System', 'shop', {}, { 'openproject.org/project': 'web' }),
      entity(
        'Resource',
        'api',
        { type: 'openproject-project' },
        { 'openproject.org/project': 'api' },
      ),
    ];
    const systems = async (provider: JsonObject) =>
      (
        await setup({
          projects: projectsOf('api', 'web'),
          provider,
          catalog,
        }).refresh()
      ).map(({ spec }) => spec!.system);

    it('is set when the option is on', async () => {
      expect(await systems({ fillSpecSystem: true })).toEqual([
        'system:default/shop',
        undefined,
      ]);
    });

    it('is not set by default', async () => {
      expect(await systems({})).toEqual([undefined, undefined]);
    });
  });

  describe('after an event of the webhook', () => {
    const projects = projectsOf('top', 'top/shop', 'top/shop/api', 'other');
    const provider = {
      structure: [{ project: 'top', entity: 'group:default/division' }],
      filter: { exclude: ['other'] },
    };
    const catalog = [entity('Group', 'division')];
    const locationKey = 'openproject-provider:default';

    it('replaces only the entity of the project', async () => {
      const { applyMutation, sendEvent } = setup({
        projects,
        provider,
        catalog,
      });

      await sendEvent({ instance: 'default', projectId: 3 });

      expect(applyMutation).toHaveBeenCalledTimes(1);
      const [{ type, added, removed }] = applyMutation.mock.calls[0];
      expect({ type, removed }).toEqual({ type: 'delta', removed: [] });
      expect(added).toEqual([
        {
          locationKey,
          entity: expect.objectContaining({
            metadata: expect.objectContaining({ name: 'api', title: 'API' }),
            // From the projects above, as in a full import.
            spec: expect.objectContaining({
              owner: 'group:default/division',
            }),
          }),
        },
      ]);
    });

    it('removes the entity of a project that does not count any more', async () => {
      const { applyMutation, sendEvent } = setup({ projects, provider });

      await sendEvent({ instance: 'default', projectId: 4 });

      expect(applyMutation).toHaveBeenCalledWith({
        type: 'delta',
        added: [],
        removed: [{ entityRef: 'resource:default/other', locationKey }],
      });
    });

    it('does nothing for a project that the bot cannot see', async () => {
      const { applyMutation, sendEvent } = setup({ projects });

      await sendEvent({ instance: 'default', projectId: 99 });
      expect(applyMutation).not.toHaveBeenCalled();
    });

    it('ignores another instance', async () => {
      const { listProjects, sendEvent } = setup({ projects });

      await sendEvent({ instance: 'second', projectId: 1 });

      expect(listProjects).not.toHaveBeenCalled();
    });

    it('waits for the next import when OpenProject does not answer', async () => {
      const { applyMutation, listProjects, logger, sendEvent } = setup({
        projects,
      });
      listProjects.mockRejectedValue(new Error('down'));

      await sendEvent({ instance: 'default', projectId: 1 });

      expect(applyMutation).not.toHaveBeenCalled();
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });
});
