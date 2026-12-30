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

import type { BackstageCredentials } from '@backstage/backend-plugin-api';
import type { ActionsRegistryService } from '@backstage/backend-plugin-api/alpha';
import { parseEntityRef } from '@backstage/catalog-model';
import { InputError, NotFoundError } from '@backstage/errors';
import type {
  OpenProjectConfig,
  WorkPackageDto,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { z } from 'zod/v3';
import { toPlainText } from './html';
import { parseListQuery } from './listQuery';
import type { ProjectCreator } from './ProjectCreator';
import type { Readers } from './readers';
import type { EntityScopeReader } from './scope';
import type { WorkPackageWrites } from './WorkPackageWrites';
import {
  addCommentSchema,
  createProjectSchema,
  createWorkPackageSchema,
  updateStatusSchema,
} from './writeRequests';

const MAX_DESCRIPTION = 4000;
const MAX_COMMENT = 1000;
const MAX_CHILDREN = 20;
const MAX_LIST = 50;

const entityRefSchema = z
  .string()
  .describe('Reference of the catalog entity, for example component:shop');
const idSchema = z
  .number()
  .int()
  .positive()
  .describe('Number of the work package');

const workPackageSchema = z.object({
  id: z.number(),
  subject: z.string(),
  project: z.object({
    id: z.number(),
    identifier: z.string(),
    name: z.string(),
  }),
  type: z.string(),
  status: z.object({
    name: z.string(),
    isClosed: z.boolean(),
    color: z.string().optional(),
  }),
  priority: z.string().optional(),
  assignee: z
    .object({
      kind: z.enum(['user', 'group']),
      id: z.number(),
      name: z.string(),
    })
    .optional(),
  version: z.string().optional(),
  parent: z
    .object({ id: z.number(), subject: z.string().optional() })
    .optional(),
  startDate: z.string().optional().describe('YYYY-MM-DD'),
  dueDate: z.string().optional().describe('YYYY-MM-DD'),
  percentageDone: z.number().optional(),
  spentTime: z.string().optional().describe('ISO 8601 duration'),
  updatedAt: z.string(),
  url: z.string().describe('The work package in OpenProject'),
});

const readEntityRef = (value: string) => {
  try {
    return parseEntityRef(value, { defaultKind: 'component' });
  } catch {
    throw new InputError(`'${value}' is not the reference of an entity`);
  }
};

/** The fields of a list, without what only the details have. */
const toWorkPackage = (item: WorkPackageDto): WorkPackageDto =>
  workPackageSchema.parse(item);

/** Registers the actions that read work packages. */
export function registerReadActions(
  registry: ActionsRegistryService,
  options: {
    scopes: EntityScopeReader;
    /** What the caller reads OpenProject with. */
    readersFor: (credentials: BackstageCredentials) => Promise<Readers>;
  },
): void {
  const { scopes, readersFor } = options;

  registry.register({
    name: 'get-work-package',
    title: 'Get an OpenProject work package',
    description:
      'Reads one work package (a task, bug or feature) of OpenProject by its number, with its description, parent, children and latest comments as plain text.',
    schema: {
      input: () => z.object({ id: idSchema }),
      output: () =>
        workPackageSchema.extend({
          description: z.string(),
          entityRef: z
            .string()
            .describe('A catalog entity that uses the project'),
          children: z.array(
            z.object({
              id: z.number(),
              subject: z.string().optional(),
              status: z.string().optional(),
            }),
          ),
          recentComments: z.array(
            z.object({
              user: z.string(),
              createdAt: z.string(),
              text: z.string(),
            }),
          ),
        }),
    },
    attributes: { readOnly: true, destructive: false, idempotent: true },
    action: async ({ input: { id }, credentials }) => {
      const { details } = await readersFor(credentials);
      const project = await details.getProjectIdentifier(id);
      const entityRef = await scopes.findEntityRef(project, credentials);
      // The same text as for one that does not exist.
      if (!entityRef) throw new NotFoundError(`Work package #${id} not found`);
      const scope = await scopes.read(parseEntityRef(entityRef), credentials, {
        includeSubprojects: false,
      });
      const detail = await details.getDetail(scope, id);
      const comments = await details.getComments(scope, id);
      return {
        output: {
          ...toWorkPackage(detail),
          description: toPlainText(detail.descriptionHtml, MAX_DESCRIPTION),
          entityRef,
          children: detail.children.slice(0, MAX_CHILDREN),
          recentComments: comments.map(({ user, createdAt, commentHtml }) => ({
            user,
            createdAt,
            text: toPlainText(commentHtml ?? '', MAX_COMMENT),
          })),
        },
      };
    },
  });

  registry.register({
    name: 'list-work-packages',
    title: 'List OpenProject work packages',
    description: [
      'Lists the work packages (tasks, bugs, features) of OpenProject for a catalog entity, the latest change first. Lists open ones by default.',
      'Set includeSubprojects to true for a question about a parent project as a whole, for example "what is overdue in payments"; without it the answer leaves the subprojects out. `scope` in the answer tells which one it was.',
    ].join(' '),
    schema: {
      input: () =>
        z.object({
          entityRef: entityRefSchema,
          status: z.enum(['open', 'closed', 'all']).optional(),
          includeSubprojects: z.boolean().optional(),
          limit: z
            .number()
            .int()
            .positive()
            .optional()
            .describe(`Default: 20, at most ${MAX_LIST}`),
        }),
      output: () =>
        z.object({
          items: z.array(workPackageSchema),
          total: z.number(),
          scope: z.enum(['project', 'subtree']),
        }),
    },
    attributes: { readOnly: true, destructive: false, idempotent: true },
    action: async ({ input, credentials }) => {
      const includeSubprojects = input.includeSubprojects ?? false;
      const scope = await scopes.read(
        readEntityRef(input.entityRef),
        credentials,
        { includeSubprojects },
      );
      const { workPackages } = await readersFor(credentials);
      const page = await workPackages.listWorkPackages(scope, {
        ...parseListQuery({ status: input.status }),
        includeSubprojects,
        pageSize: Math.min(input.limit ?? 20, MAX_LIST),
      });
      return {
        output: {
          items: page.items.map(toWorkPackage),
          total: page.total,
          scope: includeSubprojects
            ? ('subtree' as const)
            : ('project' as const),
        },
      };
    },
  });
}

/** Registers the actions that change OpenProject. */
export function registerWriteActions(
  registry: ActionsRegistryService,
  options: {
    writes: WorkPackageWrites;
    projects: ProjectCreator;
    identity: OpenProjectConfig['identity'];
  },
): void {
  const { writes, projects, identity } = options;
  const isBot = identity === 'bot';

  registry.register({
    name: 'create-project',
    title: 'Create an OpenProject project',
    description:
      'Creates a project in OpenProject. Only for a call by a plugin such as the Scaffolder, not for a user or an agent.',
    schema: {
      input: () => createProjectSchema,
      output: () =>
        z.object({ id: z.number(), identifier: z.string(), url: z.string() }),
    },
    attributes: { readOnly: false, destructive: false, idempotent: false },
    action: async ({ input, credentials }) => ({
      output: await projects.create(credentials, input),
    }),
  });

  registry.register({
    name: 'create-work-package',
    title: 'Create an OpenProject work package',
    description: `Creates a work package in the OpenProject project of a catalog entity. ${
      isBot
        ? 'The author is always the bot account; the user behind the request becomes accountable for it when OpenProject knows their email address.'
        : 'The author is the user behind the request.'
    }`,
    schema: {
      input: () =>
        createWorkPackageSchema.extend({
          entityRef: entityRefSchema,
          responsible: z
            .string()
            .optional()
            .describe(
              'Reference of the user to make accountable. Only for a call by a plugin.',
            ),
        }),
      output: () =>
        z.object({
          id: z.number(),
          url: z.string(),
          responsibleSet: z.boolean().optional(),
        }),
    },
    attributes: { readOnly: false, destructive: false, idempotent: false },
    action: async ({ input: { entityRef, ...request }, credentials }) => ({
      output: await writes.create(
        readEntityRef(entityRef),
        credentials,
        request,
      ),
    }),
  });

  registry.register({
    name: 'add-comment',
    title: 'Comment on an OpenProject work package',
    description: `Adds a comment to a work package in the OpenProject projects of a catalog entity. ${
      isBot
        ? 'OpenProject shows the bot account as its author; the comment starts with the name of the user or plugin behind the request.'
        : 'OpenProject shows the user behind the request as its author.'
    }`,
    schema: {
      input: () =>
        addCommentSchema.extend({ entityRef: entityRefSchema, id: idSchema }),
      output: () => z.object({ activityId: z.number(), url: z.string() }),
    },
    attributes: { readOnly: false, destructive: false, idempotent: false },
    action: async ({ input: { entityRef, id, ...request }, credentials }) => ({
      output: await writes.addComment(
        readEntityRef(entityRef),
        credentials,
        id,
        request,
      ),
    }),
  });

  registry.register({
    name: 'update-status',
    title: 'Change the status of an OpenProject work package',
    description:
      'Changes the status of a work package in the OpenProject projects of a catalog entity. The workflow of OpenProject decides which statuses are possible; the error names them.',
    schema: {
      input: () =>
        updateStatusSchema.extend({ entityRef: entityRefSchema, id: idSchema }),
      output: () => z.object({ id: z.number(), status: z.string() }),
    },
    attributes: { readOnly: false, destructive: false, idempotent: true },
    action: async ({ input: { entityRef, id, ...request }, credentials }) => ({
      output: await writes.updateStatus(
        readEntityRef(entityRef),
        credentials,
        id,
        request,
      ),
    }),
  });
}
