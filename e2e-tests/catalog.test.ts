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

import { expect, type Page, test } from '@playwright/test';
import { openSignedIn, shot } from './support';

const PROJECT = '/catalog/default/resource/payments';

/**
 * Opens the page of an imported project. The import and the relations take
 * a moment after the start of the backend.
 */
async function openProject(page: Page): Promise<void> {
  await openSignedIn(page, PROJECT);
  await expect(async () => {
    await page.goto(PROJECT);
    await expect(
      page.getByTestId('openproject-subprojects').getByRole('listitem'),
    ).toHaveCount(2, { timeout: 5_000 });
  }).toPass({ timeout: 90_000 });
}

test.setTimeout(150_000);

test('shows a project of OpenProject with its subprojects', async ({
  page,
}) => {
  await openProject(page);

  // Its own numbers, without the subprojects.
  const own = page.getByTestId('openproject-overview');
  await expect(own.getByRole('link', { name: /^All closed/ })).toHaveText(
    'All closed2',
  );
  const row = page
    .getByTestId('openproject-subprojects')
    .getByRole('listitem')
    .filter({ hasText: 'Payment API' });
  await expect(row).toContainText('New9');
  await expect(row).toContainText('Overdue4');
  await page.getByTestId('openproject-subprojects').scrollIntoViewIfNeeded();
  await shot(page, 'project-resource');

  await row.getByRole('link', { name: 'Payment API' }).click();
  await expect(page).toHaveURL(/\/catalog\/default\/resource\/payment-api$/);
  await expect(
    page.getByTestId('openproject-overview').getByRole('link', {
      name: /^New/,
    }),
  ).toHaveText('New9');
  await expect(page.getByTestId('openproject-subprojects')).toHaveCount(0);
});

test('includes the subprojects in the table', async ({ page }) => {
  await openProject(page);
  await page.goto(`${PROJECT}/openproject`);
  // 4 open ones and the header.
  await expect(page.getByRole('row')).toHaveCount(5);
  await expect(page.getByRole('columnheader', { name: 'Project' })).toHaveCount(
    0,
  );

  // The switch itself is an input behind its picture.
  await page.getByText('Include subprojects').click();

  await expect(page).toHaveURL(/\?includeSubprojects=true$/);
  await expect(
    page.getByRole('columnheader', { name: 'Project' }),
  ).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(21);
  await page
    .getByRole('link', { name: 'Show card errors in the checkout' })
    .click();
  await expect(
    page
      .getByTestId('openproject-drawer')
      .getByRole('heading', { name: 'Show card errors in the checkout' }),
  ).toBeVisible();
  await shot(page, 'include-subprojects');
});

test('lists the imported projects in the catalog', async ({ page }) => {
  await openProject(page);
  // The catalog is the start page of the app with the new frontend system.
  const catalog = process.env.SMOKE_APP === 'app-next' ? '/' : '/catalog';
  await page.goto(
    `${catalog}?filters[kind]=resource&filters[type]=openproject-project&filters[user]=all`,
  );

  for (const name of ['Payments', 'Payment API', 'Payment web', 'Marketing']) {
    await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
  }
  // Left out by the configuration. The group `engineering` is an owner here.
  await expect(
    page.getByRole('link', { name: 'Engineering', exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole('link', { name: /^Internal/ })).toHaveCount(0);
  await shot(page, 'catalog-projects');
});
