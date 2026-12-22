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

import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import type { JsonObject } from '@backstage/types';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import catalogModuleOpenProject from '.';

async function start(providers?: JsonObject) {
  const processing = {
    addProcessor: jest.fn(),
    addEntityProvider: jest.fn(),
    addPlaceholderResolver: jest.fn(),
    setOnProcessingErrorHandler: jest.fn(),
  };
  await startTestBackend({
    extensionPoints: [[catalogProcessingExtensionPoint, processing]],
    features: [
      catalogModuleOpenProject,
      catalogServiceMock.factory(),
      mockServices.rootConfig.factory({
        data: {
          openproject: {
            instances: [{ baseUrl: 'https://op.example.com', token: 'x' }],
          },
          ...(providers && {
            catalog: { providers: { openproject: providers } },
          }),
        },
      }),
    ],
  });
  return processing;
}

describe('catalogModuleOpenProject', () => {
  it('adds the provider and the processor', async () => {
    const processing = await start({ default: { defaultOwner: 'platform' } });

    expect(
      processing.addEntityProvider.mock.lastCall![0].getProviderName(),
    ).toBe('openproject-provider:default');
    expect(processing.addProcessor).toHaveBeenCalledTimes(1);
  });

  it('adds nothing without its configuration', async () => {
    const processing = await start();

    expect(processing.addEntityProvider).not.toHaveBeenCalled();
    expect(processing.addProcessor).not.toHaveBeenCalled();
  });

  it('does not start when the structure points at a project', async () => {
    await expect(
      start({
        default: {
          defaultOwner: 'platform',
          structure: [{ project: 'dev', entity: 'resource:default/dev' }],
        },
      }),
    ).rejects.toThrow('which is the entity of an OpenProject project');
  });
});
