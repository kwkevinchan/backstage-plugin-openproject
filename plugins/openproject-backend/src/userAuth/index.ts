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

import type {
  DatabaseService,
  DiscoveryService,
  HttpAuthService,
  LoggerService,
  SchedulerService,
} from '@backstage/backend-plugin-api';
import type {
  OpenProjectInstanceConfig,
  OpenProjectUserAuthConfig,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import type { Router } from 'express';
import { OAuthClient } from './OAuthClient';
import { createUserAuthRouter } from './router';
import { UserAuth } from './UserAuth';
import { UserTokenStore } from './UserTokenStore';

export type { UserAuth } from './UserAuth';

/** Sets up what `identity: user` needs: the tables, the routes, the clean-up. */
export async function createUserAuth(options: {
  instance: OpenProjectInstanceConfig;
  userAuth: OpenProjectUserAuthConfig;
  appBaseUrl: string;
  database: DatabaseService;
  discovery: DiscoveryService;
  httpAuth: HttpAuthService;
  logger: LoggerService;
  scheduler: SchedulerService;
}): Promise<{ userAuth: UserAuth; router: Router }> {
  const { instance, userAuth: config, discovery, httpAuth, logger } = options;
  const pluginUrl = await discovery.getExternalBaseUrl('openproject');
  const userAuth = new UserAuth({
    instance,
    config,
    store: await UserTokenStore.create(options.database, instance.name),
    oauth: new OAuthClient({
      config,
      redirectUri: `${pluginUrl}/auth/callback`,
      baseUrl: instance.baseUrl,
    }),
    logger,
  });
  await options.scheduler.scheduleTask({
    id: 'openproject-user-tokens',
    frequency: { hours: 1 },
    timeout: { minutes: 10 },
    fn: () => userAuth.cleanUp(),
  });
  return {
    userAuth,
    router: createUserAuthRouter({
      httpAuth,
      userAuth,
      appOrigin: new URL(options.appBaseUrl).origin,
    }),
  };
}
