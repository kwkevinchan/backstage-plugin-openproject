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

import { expect, test } from '@playwright/test';
import { openSignedIn, shot } from './support';

const PAGE = '/catalog/default/component';

test('leads from a number on the overview to the work packages behind it', async ({
  page,
}) => {
  await openSignedIn(page, `${PAGE}/payment-api`);

  const card = page.getByTestId('openproject-overview');
  await expect(
    card.getByRole('heading', { name: 'Payment API' }),
  ).toBeVisible();
  await expect(card.getByRole('link', { name: /^New/ })).toHaveText('New9');
  await expect(card.getByRole('link', { name: /^All closed/ })).toHaveText(
    'All closed4',
  );
  await expect(card.getByRole('link', { name: /^Overdue/ })).toHaveText(
    'Overdue4',
  );
  await card.scrollIntoViewIfNeeded();
  await shot(page, 'overview-card');

  await card.getByRole('link', { name: /^In progress/ }).click();

  await expect(page).toHaveURL(/\/payment-api\/openproject\?status=\d+$/);
  await expect(
    page.getByRole('row', { name: /Raise the connection pool limit/ }),
  ).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(3);
});

test('filters the table and keeps the filters in the address', async ({
  page,
}) => {
  await openSignedIn(page, `${PAGE}/payment-api/openproject`);
  // 12 open ones and the header.
  await expect(page.getByRole('row')).toHaveCount(13);
  await shot(page, 'work-packages');

  await page.getByRole('button', { name: /Assignee/ }).click();
  await page.getByRole('option', { name: 'Platform team' }).click();
  await page.keyboard.press('Escape');

  const row = page.getByRole('row', { name: /Retry failed webhooks/ });
  await expect(page.getByRole('row')).toHaveCount(2);
  await expect(row).toContainText('Platform team');
  await expect(page).toHaveURL(/\?assignee=\d+$/);

  await page.reload();
  await expect(page.getByRole('row')).toHaveCount(2);
  await expect(row).toBeVisible();
  await shot(page, 'work-packages-filtered');
});

test('pages through the work packages of two projects', async ({ page }) => {
  await openSignedIn(
    page,
    `${PAGE}/payment-suite/openproject?status=all&pageSize=20`,
  );
  await expect(
    page.getByRole('columnheader', { name: 'Project' }),
  ).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(21);
  await shot(page, 'work-packages-two-projects');

  await page.getByRole('button', { name: /next/i }).click();

  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByRole('row')).toHaveCount(5);
});

test('shows nothing on an entity without the annotation', async ({ page }) => {
  await openSignedIn(page, `${PAGE}/unlinked`);

  await expect(page.getByText('Not linked to OpenProject.')).toBeVisible();
  await expect(page.getByTestId('openproject-overview')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'OpenProject' })).toHaveCount(0);
});
