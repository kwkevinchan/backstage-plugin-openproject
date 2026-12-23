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
import { createApi, renderOnEntity } from '../__testUtils__/render';
import { VersionsCard } from './VersionsCard';

describe('VersionsCard', () => {
  it('shows how far each version is', async () => {
    const api = createApi();
    const url = (id: number) => `https://op.example.com/versions/${id}`;
    api.getVersions.mockResolvedValue([
      { id: 18, name: '1.4', open: 0, closed: 0, url: url(18) },
      {
        id: 17,
        name: '2.0',
        sharedBy: 'Payments',
        open: 3,
        closed: 5,
        url: url(17),
      },
    ]);
    await renderOnEntity(VersionsCard, api);

    expect(await screen.findByText('5 of 8 closed')).toBeVisible();
    expect(screen.getByText(/shared by Payments/)).toBeVisible();
    expect(screen.getByRole('link', { name: /2\.0/ })).toHaveAttribute(
      'href',
      url(17),
    );
    const bar = screen.getByRole('progressbar', { name: '2.0' });
    expect(bar).toHaveAttribute('aria-valuenow', '5');
    expect(bar.firstElementChild).toHaveStyle({ width: '62.5%' });
    expect(screen.getByText('No work packages')).toBeVisible();
    expect(
      screen.getByRole('progressbar', { name: '1.4' }).firstElementChild,
    ).toHaveStyle({ width: '0%' });
  });

  it('says when no version is open', async () => {
    await renderOnEntity(VersionsCard, createApi());

    expect(await screen.findByText('No version is open.')).toBeVisible();
  });

  it('shows an error', async () => {
    const api = createApi();
    api.getVersions.mockRejectedValue(new Error('OpenProject is down'));
    await renderOnEntity(VersionsCard, api);

    expect(await screen.findByText('OpenProject is down')).toBeVisible();
  });
});
