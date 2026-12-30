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

import type { HttpAuthService } from '@backstage/backend-plugin-api';
import { InputError, NotAllowedError } from '@backstage/errors';
import express, { type Request, type Router } from 'express';
import PromiseRouter from 'express-promise-router';
import { sendErrorPage, sendPopupPage } from './callbackPage';
import { isDelegated } from './delegated';
import { AuthorizationFailedError, type UserAuth } from './UserAuth';

/** Only a page of Backstage itself: `/` and then no second one. */
function readReturnTo(value: unknown, appOrigin: string): string | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value !== 'string' ||
    !/^\/(?![/\\])/.test(value) ||
    !URL.canParse(value, appOrigin) ||
    new URL(value, appOrigin).origin !== appOrigin
  ) {
    throw new InputError('returnTo must be a path of Backstage');
  }
  return value;
}

/** The routes to connect and disconnect the OpenProject account of a user. */
export function createUserAuthRouter(options: {
  httpAuth: HttpAuthService;
  userAuth: UserAuth;
  appOrigin: string;
}): Router {
  const { httpAuth, userAuth, appOrigin } = options;

  /** The user in person; nobody may do this for them. */
  const readUserInPerson = async (req: Request): Promise<string> => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    if (isDelegated(req, credentials)) {
      throw new NotAllowedError('Only the user can connect OpenProject');
    }
    return credentials.principal.userEntityRef;
  };

  /** The user of the cookie; the way back from OpenProject has no token. */
  const readBrowserUser = async (req: Request): Promise<string | undefined> => {
    try {
      const { principal } = await httpAuth.credentials(req, {
        allow: ['user'],
        allowLimitedAccess: true,
      });
      return principal.userEntityRef;
    } catch {
      return undefined;
    }
  };

  const router = PromiseRouter();
  router.use('/auth', express.json());

  router.get('/auth/status', async (req, res) => {
    const { principal } = await httpAuth.credentials(req, { allow: ['user'] });
    res.json(await userAuth.getStatus(principal.userEntityRef));
  });

  router.post('/auth/start', async (req, res) => {
    const userRef = await readUserInPerson(req);
    const returnTo = readReturnTo(req.body?.returnTo, appOrigin);
    // The callback compares this cookie with the user who started.
    await httpAuth.issueUserCookie(res);
    res.json({ url: await userAuth.start(userRef, returnTo) });
  });

  router.get('/auth/callback', async (req, res) => {
    const text = (name: string) => {
      const value = req.query[name];
      return typeof value === 'string' ? value : undefined;
    };
    try {
      const { returnTo } = await userAuth.finish(
        { state: text('state'), code: text('code') },
        await readBrowserUser(req),
      );
      if (returnTo) res.redirect(302, new URL(returnTo, appOrigin).toString());
      else sendPopupPage(res, { appOrigin });
    } catch (error) {
      if (!(error instanceof AuthorizationFailedError)) throw error;
      if (error.returnTo) {
        sendErrorPage(res, {
          message: error.message,
          backUrl: new URL(error.returnTo, appOrigin).toString(),
        });
      } else sendPopupPage(res, { appOrigin, error });
    }
  });

  router.delete('/auth', async (req, res) => {
    await userAuth.disconnect(await readUserInPerson(req));
    res.status(204).end();
  });

  return router;
}
