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

test('shows a work package next to the list', async ({ page }) => {
  await openSignedIn(page, `${PAGE}/payment-api/openproject`);
  await page.getByRole('link', { name: 'Add the refund endpoint' }).click();

  const drawer = page.getByTestId('openproject-drawer');
  await expect(
    drawer.getByRole('heading', { name: 'Add the refund endpoint' }),
  ).toBeVisible();
  await expect(
    drawer.getByRole('region', { name: 'Children' }).getByRole('listitem'),
  ).toHaveCount(2);
  await expect(
    drawer.getByRole('region', { name: 'Parent' }).getByRole('link'),
  ).toContainText('Launch payments 2.0');
  await expect(
    drawer
      .getByRole('region', { name: 'Activity' })
      .getByText('Subject set to Add the refund endpoint'),
  ).toBeAttached();
  await expect(page).toHaveURL(/\/openproject\?wp=\d+$/);
  await shot(page, 'drawer');

  // The same address opens the same work package, next to another list.
  await page.goto(`${page.url()}&status=closed`);
  await expect(
    drawer.getByRole('heading', { name: 'Add the refund endpoint' }),
  ).toBeVisible();
  await expect(
    page.getByRole('row', { name: /Upgrade the database driver/ }),
  ).toBeVisible();

  await drawer.getByRole('button', { name: 'Close the work package' }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page).toHaveURL(/\?status=closed$/);
});

test('shows a description without running its scripts', async ({ page }) => {
  await openSignedIn(page, `${PAGE}/payment-suite/openproject`);
  await page
    .getByRole('link', { name: 'Show card errors in the checkout' })
    .click();

  const drawer = page.getByTestId('openproject-drawer');
  const description = drawer.getByRole('region', { name: 'Description' });
  await expect(description.getByRole('table')).toBeVisible();
  await expect(
    drawer.getByRole('region', { name: 'Related to' }).getByRole('listitem'),
  ).toHaveCount(1);
  expect(
    await page.evaluate(() => (window as any).__openprojectXss),
  ).toBeUndefined();
  await shot(page, 'drawer-description');
});

test('finds only work packages of the entity', async ({ page }) => {
  await openSignedIn(page, `${PAGE}/payment-suite/openproject`);
  await page
    .getByRole('link', { name: 'Show card errors in the checkout' })
    .click();
  await expect(page).toHaveURL(/wp=\d+/);
  const id = new URL(page.url()).searchParams.get('wp');

  await page.goto(`${PAGE}/payment-api/openproject?wp=${id}`);

  await expect(
    page.getByTestId('openproject-drawer').getByText('Not found'),
  ).toBeVisible();
  await shot(page, 'drawer-not-found');
});
