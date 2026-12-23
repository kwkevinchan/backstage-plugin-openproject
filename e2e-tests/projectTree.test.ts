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

test.setTimeout(150_000);

test('shows the projects of everything that a group owns', async ({ page }) => {
  const url = '/catalog/default/group/guests/openproject-tree';
  await openSignedIn(page, url);
  const tree = page.getByRole('navigation', { name: 'Projects' });
  // The relations of the group take a moment after the start of the backend.
  await expect(async () => {
    await page.goto(url);
    await expect(
      tree.getByRole('button', { name: /^guests\s*22 open/i }),
    ).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 90_000 });

  await expect(page.getByRole('row')).toHaveCount(21);
  await expect(
    page.getByRole('columnheader', { name: 'Project' }),
  ).toBeVisible();
  await shot(page, 'project-tree');

  await tree.getByRole('button', { name: /^Payment web/ }).click();
  await expect(page).toHaveURL(/\?node=project%3Apayment-web$/);
  await expect(page.getByRole('row')).toHaveCount(7);
  await page
    .getByRole('link', { name: 'Show card errors in the checkout' })
    .click();
  await expect(
    page
      .getByTestId('openproject-drawer')
      .getByRole('heading', { name: 'Show card errors in the checkout' }),
  ).toBeVisible();
  await shot(page, 'project-tree-drawer');
});

test('shows how far the versions are', async ({ page }) => {
  await openSignedIn(page, '/catalog/default/component/payment-api');

  const card = page.getByTestId('openproject-versions');
  await expect(card.getByRole('listitem')).toHaveCount(2);
  await expect(card.getByText('shared by Payments')).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  await shot(page, 'versions');
});
