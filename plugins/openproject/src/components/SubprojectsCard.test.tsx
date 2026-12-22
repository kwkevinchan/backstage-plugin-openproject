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

import { screen, waitFor, within } from '@testing-library/react';
import type { Entity } from '@backstage/catalog-model';
import {
  catalogApiRef,
  EntityProvider,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { createApi, summary } from '../__testUtils__/render';
import { openProjectApiRef } from '../api';
import { SubprojectsCard } from './SubprojectsCard';

const project = (name: string, title: string, ...parts: string[]): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name, namespace: 'default', title },
  spec: { type: 'openproject-project', owner: 'guests' },
  relations: parts.map(part => ({
    type: 'hasPart',
    targetRef: `resource:default/${part}`,
  })),
});

async function render(
  entity: Entity,
  catalog: Entity[],
  api: ReturnType<typeof createApi> = createApi(),
) {
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [openProjectApiRef, api],
        [catalogApiRef, catalogApiMock({ entities: catalog })],
      ]}
    >
      <EntityProvider entity={entity}>
        <SubprojectsCard />
      </EntityProvider>
    </TestApiProvider>,
    {
      mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
    },
  );
  return api;
}

const card = () => screen.queryByTestId('openproject-subprojects');

describe('SubprojectsCard', () => {
  it('shows the numbers of each project directly below', async () => {
    const api = createApi();
    api.getSummary.mockImplementation(async entity =>
      entity.metadata.name === 'web'
        ? { ...summary, statuses: [], total: 0, overdue: 0 }
        : summary,
    );
    await render(
      project('payments', 'Payments', 'web', 'api'),
      [
        project('web', 'Web'),
        project('api', 'API', 'sdk'),
        project('sdk', 'SDK'),
      ],
      api,
    );

    const [first, second, ...rest] = await screen.findAllByRole('listitem');
    expect(rest).toEqual([]);
    expect(within(first).getByRole('link', { name: 'API' })).toHaveAttribute(
      'href',
      '/catalog/default/resource/api',
    );
    await waitFor(() =>
      expect(first).toHaveTextContent(
        /^APINew9In progress2All closed4Overdue4$/,
      ),
    );
    expect(second).toHaveTextContent('WebNo work packages');
  });

  it('shows the error of one project in its row', async () => {
    const api = createApi();
    api.getSummary.mockRejectedValueOnce(new Error('not found'));
    await render(
      project('payments', 'Payments', 'a', 'b'),
      [project('a', 'A'), project('b', 'B')],
      api,
    );

    expect(await screen.findByText('not found')).toBeVisible();
    expect(await screen.findByText('Overdue')).toBeVisible();
  });

  it('reads the first 20 and tells how many are left', async () => {
    const names = Array.from({ length: 23 }, (_, index) => `p${index + 10}`);
    const api = await render(
      project('top', 'Top', ...names),
      names.map(name => project(name, name)),
    );

    expect(await screen.findByText('3 more in the catalog')).toBeVisible();
    expect(screen.getAllByRole('listitem')).toHaveLength(20);
    expect(api.getSummary).toHaveBeenCalledTimes(20);
  });

  it('is not there when the user can read none of them', async () => {
    await render(project('payments', 'Payments', 'api'), []);

    await waitFor(() => expect(card()).not.toBeInTheDocument());
  });
});
