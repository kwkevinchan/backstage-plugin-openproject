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

test('shows an entity that is linked to OpenProject', async ({ page }) => {
  await openSignedIn(page, '/catalog/default/component/payment-api');

  await expect(
    page.getByRole('heading', { name: 'Payment API' }),
  ).toBeVisible();
  await expect(
    page.getByText('Linked to one OpenProject project.'),
  ).toBeVisible();
  await shot(page, 'entity');
});

test('serves the backend plugin', async ({ request }) => {
  const response = await request.get(
    'http://localhost:7007/api/openproject/health',
  );

  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: 'ok' });
});
