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

import { Suspense } from 'react';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import { renderInTestApp } from '@backstage/frontend-test-utils';
import { screen } from '@testing-library/react';
import { createApi } from './__testUtils__/render';
import { openProjectApiRef } from './api';
import { VersionsCard } from './components/VersionsCard';

const renderInChinese = (api: ReturnType<typeof createApi>) =>
  renderInTestApp(
    <Suspense fallback={null}>
      <EntityProvider
        entity={{
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: { name: 'payment-api' },
        }}
      >
        <VersionsCard />
      </EntityProvider>
    </Suspense>,
    {
      apis: [[openProjectApiRef, api]],
      config: {
        app: {
          baseUrl: 'http://localhost:3000',
          extensions: [
            {
              'api:app/app-language': {
                config: {
                  availableLanguages: ['en', 'zh-TW'],
                  defaultLanguage: 'zh-TW',
                },
              },
            },
          ],
        },
        backend: { baseUrl: 'http://localhost:7007' },
      },
    },
  );

const backendError = (code: string) =>
  Object.assign(new Error('OpenProject could not be read'), {
    cause: { message: 'OpenProject could not be read', code },
  });

describe('in an app in zh-TW', () => {
  it('shows a sentence of the page in Chinese', async () => {
    renderInChinese(createApi());

    expect(await screen.findByText('沒有開啟中的版本。')).toBeInTheDocument();
  });

  it('shows an error of the backend in Chinese', async () => {
    const api = createApi();
    api.getVersions.mockRejectedValue(backendError('unreadable'));
    renderInChinese(api);

    expect(await screen.findByText('無法讀取 OpenProject')).toBeInTheDocument();
  });

  it.each([
    ['authorization_expired', /授權已過期/],
    ['not_connected', /還沒有連接/],
    ['no_permission', /沒有這項操作的權限/],
    ['project_not_accessible', /payment-api/],
  ])('has a text for %s', async (code, text) => {
    const api = createApi();
    const error = backendError(code);
    Object.assign(error.cause, { params: { project: 'payment-api' } });
    api.getVersions.mockRejectedValue(error);
    renderInChinese(api);

    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('shows the message of an error whose code it does not know', async () => {
    const api = createApi();
    api.getVersions.mockRejectedValue(backendError('from_a_newer_backend'));
    renderInChinese(api);

    expect(
      await screen.findByText('OpenProject could not be read'),
    ).toBeInTheDocument();
  });
});
