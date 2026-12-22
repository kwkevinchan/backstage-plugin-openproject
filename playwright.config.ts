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

import { defineConfig } from '@playwright/test';

/**
 * Smoke test of one development app against the development backend and the
 * OpenProject test server. Start OpenProject first: `yarn openproject:up`.
 *
 *   SMOKE_APP=app yarn test:e2e        # legacy frontend system
 *   SMOKE_APP=app-next yarn test:e2e   # new frontend system
 *
 * Screenshots of the steps go to e2e-test-results/<app>.
 */
const app = process.env.SMOKE_APP ?? 'app';
const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: 'e2e-tests',
  timeout: 120_000,
  expect: { timeout: 30_000 },
  workers: 1,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: `e2e-test-report/${app}` }],
  ],
  webServer: [
    {
      command: `yarn workspace ${app} start`,
      url: 'http://localhost:3000',
      reuseExistingServer: !ci,
      timeout: 600_000,
    },
    {
      command: 'yarn workspace backend start',
      url: 'http://localhost:7007/.backstage/health/v1/readiness',
      reuseExistingServer: !ci,
      timeout: 600_000,
    },
  ],
  use: {
    actionTimeout: 30_000,
    baseURL: 'http://localhost:3000',
    colorScheme: 'light',
    viewport: { width: 1920, height: 1080 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  outputDir: `node_modules/.cache/e2e-test-results/${app}`,
  projects: [{ name: app }],
});
