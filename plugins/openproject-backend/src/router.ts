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
  BackstageCredentials,
  HttpAuthService,
} from '@backstage/backend-plugin-api';
import express, { type Request, type Router } from 'express';
import PromiseRouter from 'express-promise-router';
import { parseId, parseListQuery } from './listQuery';
import type { Readers } from './readers';
import type { EntityScope, EntityScopeReader } from './scope';
import {
  addCommentSchema,
  createWorkPackageSchema,
  parseBody,
  updateStatusSchema,
} from './writeRequests';
import type { WorkPackageWrites } from './WorkPackageWrites';

const ENTITY = '/entity/:kind/:namespace/:name';

/** The HTTP routes of the plugin, under `/api/openproject`. */
export async function createRouter(options: {
  httpAuth: HttpAuthService;
  scopes: EntityScopeReader;
  /** What the caller reads OpenProject with. */
  readersFor: (credentials: BackstageCredentials) => Promise<Readers>;
  /** Without it the routes that change something do not exist. */
  writes?: WorkPackageWrites;
}): Promise<Router> {
  const { httpAuth, scopes, writes } = options;
  const router = PromiseRouter();
  router.use(express.json());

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
  const treeScopeOf = async (
    req: Request,
    node?: string,
  ): Promise<EntityScope> => {
    const { kind, namespace, name } = req.params;
    return scopes.readTreeScope(
      { kind, namespace, name },
      await httpAuth.credentials(req),
      node,
    );
  };
  const listScopeOf = async (req: Request) => {
    const query = parseListQuery(req.query);
    const scope = query.tree
      ? await treeScopeOf(req, query.node)
      : await scopeOf(req, query);
    return { query, scope };
  };
  // One work package opens from a list with and without the subprojects.
  const detailScopeOf = (req: Request) =>
    parseListQuery(req.query).tree
      ? treeScopeOf(req)
      : scopeOf(req, { includeSubprojects: true });

  const readersOf = async (req: Request) =>
    options.readersFor(await httpAuth.credentials(req));

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get(`${ENTITY}/summary`, async (req, res) => {
    const { scope, query } = await listScopeOf(req);
    const { workPackages } = await readersOf(req);
    res.json(await workPackages.getSummary(scope, query));
  });

  router.get(`${ENTITY}/work-packages`, async (req, res) => {
    const { scope, query } = await listScopeOf(req);
    const { workPackages } = await readersOf(req);
    res.json(await workPackages.listWorkPackages(scope, query));
  });

  router.get(`${ENTITY}/work-packages/:id`, async (req, res) => {
    const scope = await detailScopeOf(req);
    const { details } = await readersOf(req);
    res.json(await details.getDetail(scope, parseId(req.params.id)));
  });

  router.get(`${ENTITY}/work-packages/:id/activities`, async (req, res) => {
    const scope = await detailScopeOf(req);
    const { details } = await readersOf(req);
    res.json(await details.getActivities(scope, parseId(req.params.id)));
  });

  router.get(`${ENTITY}/filter-options`, async (req, res) => {
    const { scope, query } = await listScopeOf(req);
    const { workPackages } = await readersOf(req);
    res.json(await workPackages.getFilterOptions(scope, query));
  });

  router.get(`${ENTITY}/versions`, async (req, res) => {
    const { scope, query } = await listScopeOf(req);
    const { workPackages } = await readersOf(req);
    res.json(await workPackages.getVersions(scope, query));
  });

  router.get(`${ENTITY}/tree`, async (req, res) => {
    const { kind, namespace, name } = req.params;
    const tree = await scopes.readTree(
      { kind, namespace, name },
      await httpAuth.credentials(req),
    );
    const { trees } = await readersOf(req);
    res.json(await trees.addNumbers(tree));
  });

  if (writes) {
    const requestOf = async (req: Request) => {
      const { kind, namespace, name } = req.params;
      return {
        entityRef: { kind, namespace, name },
        credentials: await httpAuth.credentials(req),
      };
    };

    router.post(`${ENTITY}/work-packages`, async (req, res) => {
      const { entityRef, credentials } = await requestOf(req);
      const input = parseBody(createWorkPackageSchema, req.body);
      res.status(201).json(await writes.create(entityRef, credentials, input));
    });

    router.post(`${ENTITY}/work-packages/:id/comments`, async (req, res) => {
      const { entityRef, credentials } = await requestOf(req);
      const id = parseId(req.params.id);
      const input = parseBody(addCommentSchema, req.body);
      res
        .status(201)
        .json(await writes.addComment(entityRef, credentials, id, input));
    });

    router.patch(`${ENTITY}/work-packages/:id/status`, async (req, res) => {
      const { entityRef, credentials } = await requestOf(req);
      const id = parseId(req.params.id);
      const input = parseBody(updateStatusSchema, req.body);
      res.json(await writes.updateStatus(entityRef, credentials, id, input));
    });
  }

  return router;
}
