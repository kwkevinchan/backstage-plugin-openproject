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
  type BackendFeature,
  type BackstageCredentials,
  type BackstageUserPrincipal,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import {
  type ActionsRegistryService,
  actionsRegistryServiceRef,
} from '@backstage/backend-plugin-api/alpha';
import { actionsRegistryServiceMock } from '@backstage/backend-test-utils/alpha';
import type { Entity } from '@backstage/catalog-model';
import type { JsonObject } from '@backstage/types';
import {
  catalogServiceRef,
  type CatalogServiceRequestOptions,
} from '@backstage/plugin-catalog-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import {
  type EventsService,
  eventsServiceRef,
} from '@backstage/plugin-events-node';
import openProjectPlugin from '..';

/** May read no entity. */
export const outsider = mockCredentials.user('user:default/outsider');

export const component = (
  name: string,
  annotations?: Record<string, string>,
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: { name, namespace: 'default', annotations },
  spec: { type: 'service', lifecycle: 'experimental', owner: 'guests' },
});

/** The entity of a project as the catalog module imports it. */
export const projectResource = (
  identifier: string,
  ...subprojects: string[]
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name: identifier,
    namespace: 'default',
    annotations: { 'openproject.org/project': identifier },
  },
  spec: { type: 'openproject-project', owner: 'guests' },
  relations: subprojects.map(name => ({
    type: 'hasPart',
    targetRef: `resource:default/${name}`,
  })),
});

/** Starts the plugin with a catalog that hides everything from `outsider`. */
export async function startOpenProjectBackend(options: {
  instance: JsonObject;
  entities: Entity[];
  identity?: 'bot' | 'user';
  write?: JsonObject;
  tree?: JsonObject;
  /** Receives the actions of the plugin. */
  actions?: ActionsRegistryService;
  /** Receives the events of the plugin. */
  events?: EventsService;
  /** Other services than the default ones of the test backend. */
  services?: BackendFeature[];
}) {
  const catalog = catalogServiceMock({ entities: options.entities });
  const getEntityByRef = catalog.getEntityByRef.bind(catalog);
  jest
    .spyOn(catalog, 'getEntityByRef')
    .mockImplementation(async (ref, request) => {
      const { principal } = (request as CatalogServiceRequestOptions)
        .credentials as BackstageCredentials<BackstageUserPrincipal>;
      return principal.userEntityRef === outsider.principal.userEntityRef
        ? undefined
        : getEntityByRef(ref, request);
    });

  const getEntities = catalog.getEntities.bind(catalog);
  jest
    .spyOn(catalog, 'getEntities')
    .mockImplementation(async (query, request) => {
      const { principal } = (request as CatalogServiceRequestOptions)
        .credentials as BackstageCredentials<BackstageUserPrincipal>;
      return principal.userEntityRef === outsider.principal.userEntityRef
        ? { items: [] }
        : getEntities(query, request);
    });

  return startTestBackend({
    features: [
      openProjectPlugin,
      mockServices.rootConfig.factory({
        data: {
          app: { baseUrl: 'http://localhost:3000' },
          openproject: {
            instances: [options.instance],
            ...(options.identity && { identity: options.identity }),
            ...(options.write && { write: options.write }),
            ...(options.tree && { tree: options.tree }),
          },
        },
      }),
      createServiceFactory({
        service: catalogServiceRef,
        deps: {},
        factory: () => catalog,
      }),
      ...(options.services ?? []),
      ...(options.events
        ? [
            createServiceFactory({
              service: eventsServiceRef,
              deps: {},
              factory: () => options.events!,
            }),
          ]
        : []),
      createServiceFactory({
        service: actionsRegistryServiceRef,
        deps: {},
        factory: () => options.actions ?? actionsRegistryServiceMock(),
      }),
    ],
  });
}
