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

import { screen } from '@testing-library/react';
import { createApi, renderOnEntity, summary } from '../__testUtils__/render';
import { OverviewCard } from './OverviewCard';

describe('OverviewCard', () => {
  it('shows the open statuses, all closed ones together and what is overdue', async () => {
    await renderOnEntity(OverviewCard, createApi());

    expect(screen.getByRole('heading', { name: 'Payment API' })).toBeVisible();
    expect(
      screen.getByRole('link', { name: /Open in OpenProject/ }),
    ).toHaveAttribute('href', 'https://op.example.com/projects/payment-api');

    const links = screen
      .getAllByRole('link')
      .slice(1)
      .map(link => [link.textContent, link.getAttribute('href')]);
    expect(links).toEqual([
      ['New9', '/openproject?status=1'],
      ['In progress2', '/openproject?status=7'],
      ['All closed4', '/openproject?status=closed'],
      ['Overdue4', '/openproject?overdue=true'],
    ]);
  });

  it('names no overdue ones when there are none', async () => {
    const api = createApi();
    api.getSummary.mockResolvedValue({ ...summary, overdue: 0 });

    await renderOnEntity(OverviewCard, api);

    expect(screen.queryByText('Overdue')).not.toBeInTheDocument();
  });

  const empty = { ...summary, statuses: [], overdue: 0, total: 0 };

  it('says that a project is empty', async () => {
    const api = createApi();
    api.getSummary.mockResolvedValue(empty);

    await renderOnEntity(OverviewCard, api);

    expect(
      screen.getByText('This project has no work packages yet.'),
    ).toBeVisible();
  });

  it('does not call the project empty when a saved query finds nothing', async () => {
    const api = createApi();
    api.getSummary.mockResolvedValue(empty);

    await renderOnEntity(OverviewCard, api, {
      annotations: {
        'openproject.org/project': 'payment-api',
        'openproject.org/query-id': '128',
      },
    });

    expect(
      screen.getByText('The OpenProject query #128 finds no work packages.'),
    ).toBeVisible();
  });

  it('shows an error', async () => {
    const api = createApi();
    api.getSummary.mockRejectedValue(
      new Error('OpenProject could not be read'),
    );

    await renderOnEntity(OverviewCard, api);

    expect(
      await screen.findByText('OpenProject could not be read'),
    ).toBeVisible();
  });
});
