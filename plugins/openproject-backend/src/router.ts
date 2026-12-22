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
import type { Request, Router } from 'express';
import PromiseRouter from 'express-promise-router';
import { parseId, parseListQuery } from './listQuery';
import type { EntityScope, EntityScopeReader } from './scope';
import type { WorkPackageDetailReader } from './WorkPackageDetailReader';
import type { WorkPackageReader } from './WorkPackageReader';

const ENTITY = '/entity/:kind/:namespace/:name';

/** The HTTP routes of the plugin, under `/api/openproject`. */
export async function createRouter(options: {
  httpAuth: HttpAuthService;
  scopes: EntityScopeReader;
  workPackages: WorkPackageReader;
  details: WorkPackageDetailReader;
}): Promise<Router> {
  const { httpAuth, scopes, workPackages, details } = options;
  const router = PromiseRouter();

  /** The projects always come from the entity, never from the request. */
  const scopeOf = async (
    req: Request,
    extent: { includeSubprojects: boolean },
  ): Promise<EntityScope> => {
    const { kind, namespace, name } = req.params;
    return scopes.read(
      { kind, namespace, name },
      await httpAuth.credentials(req),
      extent,
    );
  };
  const listScopeOf = async (req: Request) => {
    const query = parseListQuery(req.query);
    return { query, scope: await scopeOf(req, query) };
  };
  // One work package opens from a list with and without the subprojects.
  const detailScopeOf = (req: Request) =>
    scopeOf(req, { includeSubprojects: true });

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get(`${ENTITY}/summary`, async (req, res) => {
    const { scope, query } = await listScopeOf(req);
    res.json(await workPackages.getSummary(scope, query));
  });

  router.get(`${ENTITY}/work-packages`, async (req, res) => {
    const { scope, query } = await listScopeOf(req);
    res.json(await workPackages.listWorkPackages(scope, query));
  });

  router.get(`${ENTITY}/work-packages/:id`, async (req, res) => {
    const scope = await detailScopeOf(req);
    res.json(await details.getDetail(scope, parseId(req.params.id)));
  });

  router.get(`${ENTITY}/work-packages/:id/activities`, async (req, res) => {
    const scope = await detailScopeOf(req);
    res.json(await details.getActivities(scope, parseId(req.params.id)));
  });

  router.get(`${ENTITY}/filter-options`, async (req, res) => {
    const { scope } = await listScopeOf(req);
    res.json(await workPackages.getFilterOptions(scope));
  });

  return router;
}
