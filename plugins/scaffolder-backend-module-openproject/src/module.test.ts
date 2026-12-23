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
  createBackendPlugin,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import {
  actionsRegistryServiceRef,
  actionsServiceRef,
  type ActionsService,
} from '@backstage/backend-plugin-api/alpha';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { actionsRegistryServiceMock } from '@backstage/backend-test-utils/alpha';
import { ResponseError } from '@backstage/errors';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  scaffolderActionsExtensionPoint,
  type TemplateAction,
} from '@backstage/plugin-scaffolder-node';
import openProjectPlugin from '@kwkevinchan/backstage-plugin-openproject-backend';
import { createOpenProjectWriteActions } from './actions';
import { scaffolderModuleOpenProject } from './module';

const WRITE_ACTION_IDS = [
  'openproject:create-project',
  'openproject:create-work-package',
  'openproject:add-comment',
  'openproject:update-status',
];

async function collectRegisteredActions(writeEnabled: boolean) {
  const registered: TemplateAction<any, any, any>[] = [];
  const actionsService: ActionsService = {
    list: jest.fn(),
    invoke: jest.fn(),
  };

  const fakeScaffolder = createBackendPlugin({
    pluginId: 'scaffolder',
    register(env) {
      env.registerExtensionPoint(scaffolderActionsExtensionPoint, {
        addActions(...actions) {
          registered.push(...actions);
        },
      });
      env.registerInit({
        deps: {},
        async init() {},
      });
    },
  });

  await startTestBackend({
    features: [
      fakeScaffolder,
      scaffolderModuleOpenProject,
      mockServices.rootConfig.factory({
        data: {
          openproject: {
            instances: [
              { baseUrl: 'https://openproject.example.com', token: 'secret' },
            ],
            write: { enabled: writeEnabled },
          },
        },
      }),
      createServiceFactory({
        service: actionsServiceRef,
        deps: {},
        factory: () => actionsService,
      }),
    ],
  });

  return { registered, actionsService };
}

function makeActionContext(input: Record<string, unknown>) {
  const credentials = mockCredentials.user('user:default/alice');
  const output = jest.fn();
  return {
    credentials,
    output,
    ctx: {
      input,
      output,
      getInitiatorCredentials: jest.fn().mockResolvedValue(credentials),
    } as any,
  };
}

describe('scaffolderModuleOpenProject', () => {
  it('registers no actions when openproject.write.enabled is false', async () => {
    const { registered } = await collectRegisteredActions(false);
    expect(registered).toEqual([]);
  });

  it('registers the four write actions when openproject.write.enabled is true', async () => {
    const { registered } = await collectRegisteredActions(true);
    expect(registered.map(action => action.id)).toEqual(WRITE_ACTION_IDS);
  });

  it('forwards input and credentials and passes every output to ctx.output', async () => {
    const invoke = jest.fn().mockResolvedValue({
      output: {
        id: 42,
        identifier: 'payments-api',
        url: 'https://openproject.example.com/projects/payments-api',
      },
    });
    const actions = createOpenProjectWriteActions({
      list: jest.fn(),
      invoke,
    });
    const createProject = actions.find(
      action => action.id === 'openproject:create-project',
    )!;
    const { ctx, credentials, output } = makeActionContext({
      name: 'Payments API',
      identifier: 'payments-api',
    });

    await createProject.handler(ctx);

    expect(invoke).toHaveBeenCalledWith({
      id: 'openproject:create-project',
      input: { name: 'Payments API', identifier: 'payments-api' },
      credentials,
    });
    expect(output).toHaveBeenCalledTimes(3);
    expect(output).toHaveBeenCalledWith('id', 42);
    expect(output).toHaveBeenCalledWith('identifier', 'payments-api');
    expect(output).toHaveBeenCalledWith(
      'url',
      'https://openproject.example.com/projects/payments-api',
    );
  });

  it('unwraps ResponseError cause when cause.message is non-empty', async () => {
    const responseError = await ResponseError.fromResponse(
      new Response(
        JSON.stringify({
          error: {
            name: 'ConflictError',
            message: 'Identifier has already been taken.',
          },
          request: {
            method: 'POST',
            url: '/api/openproject/.backstage/actions',
          },
          response: { statusCode: 400 },
        }),
        {
          status: 400,
          statusText: 'Bad Request',
          headers: { 'content-type': 'application/json' },
        },
      ),
    );
    const actions = createOpenProjectWriteActions({
      list: jest.fn(),
      invoke: jest.fn().mockRejectedValue(responseError),
    });
    const createProject = actions.find(
      action => action.id === 'openproject:create-project',
    )!;
    const { ctx } = makeActionContext({
      name: 'Payments API',
      identifier: 'payments-api',
    });

    await expect(createProject.handler(ctx)).rejects.toBe(responseError.cause);
    await expect(createProject.handler(ctx)).rejects.toThrow(
      'Identifier has already been taken.',
    );
  });

  it('rethrows non-ResponseError errors and ResponseErrors with empty cause message as-is', async () => {
    const networkError = new TypeError('fetch failed');
    const actions = createOpenProjectWriteActions({
      list: jest.fn(),
      invoke: jest.fn().mockRejectedValue(networkError),
    });
    const updateStatus = actions.find(
      action => action.id === 'openproject:update-status',
    )!;
    const { ctx } = makeActionContext({
      entityRef: 'component:default/shop',
      id: 12,
      status: 'In progress',
    });

    await expect(updateStatus.handler(ctx)).rejects.toBe(networkError);

    const emptyCauseError = await ResponseError.fromResponse(
      new Response(
        JSON.stringify({
          error: { name: 'Error', message: '   ' },
          request: {
            method: 'POST',
            url: '/api/openproject/.backstage/actions',
          },
          response: { statusCode: 500 },
        }),
        {
          status: 500,
          statusText: 'Internal Server Error',
          headers: { 'content-type': 'application/json' },
        },
      ),
    );
    const actionsWithEmptyCause = createOpenProjectWriteActions({
      list: jest.fn(),
      invoke: jest.fn().mockRejectedValue(emptyCauseError),
    });
    const addComment = actionsWithEmptyCause.find(
      action => action.id === 'openproject:add-comment',
    )!;

    await expect(
      addComment.handler(
        makeActionContext({
          entityRef: 'component:default/shop',
          id: 12,
          comment: 'Hello',
        }).ctx,
      ),
    ).rejects.toBe(emptyCauseError);
  });

  it('matches the input and output JSON Schemas of openproject-backend write actions', async () => {
    const registry = actionsRegistryServiceMock();
    await startTestBackend({
      features: [
        openProjectPlugin,
        mockServices.rootConfig.factory({
          data: {
            openproject: {
              instances: [
                { baseUrl: 'https://openproject.example.com', token: 'secret' },
              ],
              write: { enabled: true },
            },
          },
        }),
        createServiceFactory({
          service: catalogServiceRef,
          deps: {},
          factory: () =>
            ({
              getEntityByRef: jest.fn(),
              getEntities: jest.fn(),
            } as any),
        }),
        createServiceFactory({
          service: actionsRegistryServiceRef,
          deps: {},
          factory: () => registry,
        }),
      ],
    });

    const { actions: backendActions } = await registry.list();
    const backendByName = new Map(
      backendActions.map(action => [action.id.replace(/^test:/, ''), action]),
    );

    const moduleActions = createOpenProjectWriteActions({
      list: jest.fn(),
      invoke: jest.fn(),
    });

    expect(moduleActions).toHaveLength(WRITE_ACTION_IDS.length);
    for (const moduleAction of moduleActions) {
      const name = moduleAction.id.replace(/^openproject:/, '');
      const backendAction = backendByName.get(name);
      expect(backendAction).toBeDefined();
      expect(moduleAction.schema?.input).toEqual(backendAction!.schema.input);
      expect(moduleAction.schema?.output).toEqual(backendAction!.schema.output);
    }
  });
});
