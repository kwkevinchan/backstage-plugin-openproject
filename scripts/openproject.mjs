#!/usr/bin/env node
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

/**
 * The OpenProject test server.
 *
 *   node scripts/openproject.mjs up     # start, set up, add the example data
 *   node scripts/openproject.mjs down   # stop and remove the data
 *
 * OPENPROJECT_PORT changes the port (default 8080).
 */

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { seed } from '../docker/openproject/seed.mjs';

const composeFile = fileURLToPath(
  new URL('../docker/openproject/compose.yaml', import.meta.url),
);
const baseUrl = `http://localhost:${process.env.OPENPROJECT_PORT ?? 8080}`;

const compose = (...args) =>
  execFileSync('docker', ['compose', '-f', composeFile, ...args], {
    stdio: 'inherit',
  });

async function up() {
  console.log('Starting OpenProject; the first start takes some minutes');
  compose('up', '--detach', '--wait', '--wait-timeout', '900');
  compose(
    'exec',
    '-T',
    'openproject',
    'bash',
    '-c',
    'cd /app && bundle exec rails runner /setup.rb',
  );
  const added = await seed(baseUrl, 'local-development-admin-token');
  console.log(added ? 'Example data added' : 'Example data was already there');
  console.log(`OpenProject is ready at ${baseUrl}`);
}

switch (process.argv[2]) {
  case 'up':
    await up();
    break;
  case 'down':
    compose('down', '--volumes');
    break;
  default:
    console.error('Usage: node scripts/openproject.mjs up|down');
    process.exit(1);
}
