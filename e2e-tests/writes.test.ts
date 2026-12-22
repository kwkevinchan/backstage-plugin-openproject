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

// The last file: the others count work packages.
test('creates a work package, comments on it and changes its status', async ({
  page,
}) => {
  const subject = 'Tell the shop when a refund fails';
  await openSignedIn(
    page,
    '/catalog/default/component/payment-api/openproject',
  );
  await page.getByRole('button', { name: 'Create work package' }).click();

  const dialog = page.getByRole('dialog', { name: 'Create work package' });
  await dialog.getByLabel('Subject').fill(subject);
  await dialog.getByLabel('Description').fill('The shop needs a **webhook**.');
  await expect(dialog.getByRole('button', { name: /Type/ })).toContainText(
    'Task',
  );
  await dialog.getByRole('button', { name: /Type/ }).click();
  await page.getByRole('option', { name: 'Bug' }).click();
  await shot(page, 'create-dialog');
  await dialog.getByRole('button', { name: 'Create', exact: true }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('row', { name: subject })).toBeVisible();
  await shot(page, 'created');
  await page
    .getByRole('link', { name: /Work package #\d+ was created/ })
    .click();

  const drawer = page.getByTestId('openproject-drawer');
  await expect(drawer.getByRole('heading', { name: subject })).toBeVisible();
  await expect(
    drawer.getByText('Created by Guest through Backstage.'),
  ).toBeVisible();
  await expect(
    drawer.getByRole('definition').filter({ hasText: 'Dana Miller' }),
  ).toBeVisible();

  await drawer.getByRole('button', { name: /Status/ }).click();
  await page.getByRole('option', { name: 'In progress' }).click();
  const activity = drawer.getByRole('region', { name: 'Activity' });
  await expect(
    activity.getByText('Status changed from New to In progress'),
  ).toBeAttached();

  await drawer.getByLabel('New comment').fill('The **tests** are missing.');
  await drawer.getByRole('button', { name: 'Add comment' }).click();
  await expect(activity.getByText('are missing.')).toBeVisible();
  await expect(
    activity.getByText('Commented by Guest through Backstage.'),
  ).toBeVisible();
  await expect(drawer.getByLabel('New comment')).toHaveValue('');
  await shot(page, 'drawer-writes');
});
