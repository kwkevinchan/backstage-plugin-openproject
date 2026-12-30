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

import { createHmac, timingSafeEqual } from 'node:crypto';
import type { LoggerService } from '@backstage/backend-plugin-api';
import {
  AuthenticationError,
  InputError,
  NotFoundError,
} from '@backstage/errors';
import type { EventsService } from '@backstage/plugin-events-node';
import {
  type HalActivity,
  halLink,
  halLinkId,
  type HalProject,
  type HalWorkPackage,
  OPENPROJECT_WEBHOOK_TOPIC,
  type OpenProjectProjectEvent,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import express, { type Router } from 'express';
import PromiseRouter from 'express-promise-router';
import type { OpenProjectSource } from './OpenProjectSource';

/** What OpenProject sends; `action` is, for example, `project:updated`. */
interface WebhookPayload {
  action?: string;
  project?: HalProject;
  work_package?: HalWorkPackage;
  /** A comment. */
  activity?: HalActivity;
}

/** OpenProject signs the exact bytes that it sends. */
function isSigned(body: Buffer, signature: string, secret: string): boolean {
  const expected = Buffer.from(
    `sha1=${createHmac('sha1', secret).update(body).digest('hex')}`,
  );
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function parsePayload(body: Buffer): WebhookPayload {
  try {
    return JSON.parse(body.toString('utf8')) ?? {};
  } catch {
    throw new InputError('The webhook sent no JSON');
  }
}

/**
 * The route for the webhook of OpenProject. It has no Backstage user, so it
 * believes nothing without the signature.
 */
export function createWebhookRouter(options: {
  secret: string;
  source: OpenProjectSource;
  events: EventsService;
  logger: LoggerService;
}): Router {
  const { secret, source, events, logger } = options;
  const { name: instance } = source.instance;

  const handle = async (payload: WebhookPayload): Promise<void> => {
    const { action, project, work_package: workPackage, activity } = payload;
    if (project) {
      await source.markProjectEdited(project.id);
      const eventPayload: OpenProjectProjectEvent = {
        instance,
        projectId: project.id,
      };
      await events.publish({ topic: OPENPROJECT_WEBHOOK_TOPIC, eventPayload });
      return;
    }
    if (workPackage) {
      const projectId = halLinkId(halLink(workPackage, 'project'));
      if (projectId !== undefined) {
        await source.markWorkPackageChanged(workPackage.id, projectId);
        return;
      }
    }
    if (activity) {
      const id = halLinkId(halLink(activity, 'workPackage'));
      if (id !== undefined) {
        await source.markCommentsChanged(id);
        return;
      }
    }
    logger.debug(`Nothing to do for the webhook event '${action}'`);
  };

  const router = PromiseRouter();
  router.post(
    '/webhook/:instance',
    // The payload has the whole work package and its project in it.
    express.raw({ type: () => true, limit: '10mb' }),
    async (req, res) => {
      if (req.params.instance !== instance) {
        throw new NotFoundError('There is no such OpenProject instance');
      }
      // Without a body there is an empty object.
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (!isSigned(body, req.get('x-op-signature') ?? '', secret)) {
        throw new AuthenticationError('The signature of the webhook is wrong');
      }
      await handle(parsePayload(body));
      res.status(204).end();
    },
  );
  return router;
}
