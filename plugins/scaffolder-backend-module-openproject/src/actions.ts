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

import type { ActionsService } from '@backstage/backend-plugin-api/alpha';
import { ResponseError } from '@backstage/errors';
import {
  createTemplateAction,
  type TemplateAction,
} from '@backstage/plugin-scaffolder-node';

type InvokeInput = Parameters<ActionsService['invoke']>[0]['input'];

const PROJECT_DESCRIPTION =
  'Identifier of the OpenProject project. Needed when the entity names several projects, or for a subproject.';
const ENTITY_REF_DESCRIPTION =
  'Reference of the catalog entity, for example component:shop';
const WORK_PACKAGE_ID_DESCRIPTION = 'Number of the work package';

function unwrapError(error: unknown): unknown {
  if (
    error instanceof ResponseError &&
    error.cause &&
    typeof error.cause.message === 'string' &&
    error.cause.message.trim().length > 0
  ) {
    return error.cause;
  }
  return error;
}

async function forwardAction(
  actions: ActionsService,
  id: string,
  ctx: {
    input: unknown;
    getInitiatorCredentials?: () => Promise<
      Parameters<ActionsService['invoke']>[0]['credentials']
    >;
    output: (name: never, value: never) => void;
  },
): Promise<void> {
  const credentials = await ctx.getInitiatorCredentials?.();
  if (!credentials) {
    throw new Error('Missing initiator credentials');
  }
  let output: unknown;
  try {
    ({ output } = await actions.invoke({
      id,
      input: ctx.input as InvokeInput,
      credentials,
    }));
  } catch (error) {
    throw unwrapError(error);
  }
  if (output && typeof output === 'object' && !Array.isArray(output)) {
    for (const [key, value] of Object.entries(output)) {
      if (value !== undefined) {
        ctx.output(key as never, value as never);
      }
    }
  }
}

/**
 * Creates Scaffolder template actions that forward OpenProject write actions to
 * the backend actions service and surface the refusal cause on failure.
 */
export function createOpenProjectWriteActions(
  actions: ActionsService,
): TemplateAction<any, any, any>[] {
  return [
    createTemplateAction({
      id: 'openproject:create-project',
      description:
        'Creates a project in OpenProject. Only for a call by a plugin such as the Scaffolder, not for a user or an agent.',
      schema: {
        input: {
          name: z => z.string().trim().min(1).max(255),
          identifier: z =>
            z
              .string()
              .min(1)
              .max(100)
              .describe(
                'Lower case letters, digits, dashes and underscores. This is the value of the annotation openproject.org/project.',
              ),
          parent: z =>
            z
              .string()
              .min(1)
              .optional()
              .describe('Identifier of the project above it'),
          description: z => z.string().optional().describe('Markdown'),
        },
        output: {
          id: z => z.number(),
          identifier: z => z.string(),
          url: z => z.string(),
        },
      },
      async handler(ctx) {
        await forwardAction(actions, 'openproject:create-project', ctx);
      },
    }),
    createTemplateAction({
      id: 'openproject:create-work-package',
      description:
        'Creates a work package in the OpenProject project of a catalog entity. The author is always the bot account; the user behind the request becomes accountable for it when OpenProject knows their email address.',
      schema: {
        input: {
          project: z =>
            z.string().min(1).optional().describe(PROJECT_DESCRIPTION),
          subject: z => z.string().trim().min(1).max(255).describe('Title'),
          description: z => z.string().optional().describe('Markdown'),
          type: z =>
            z
              .string()
              .min(1)
              .optional()
              .describe(
                'Name of a type that the project uses. Default: Task, or what OpenProject chooses when the project has no Task',
              ),
          dueDate: z =>
            z
              .string()
              .regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD')
              .optional()
              .describe('YYYY-MM-DD'),
          notify: z =>
            z
              .boolean()
              .optional()
              .describe('Lets OpenProject notify people. Default: true'),
          entityRef: z => z.string().describe(ENTITY_REF_DESCRIPTION),
          responsible: z =>
            z
              .string()
              .optional()
              .describe(
                'Reference of the user to make accountable. Only for a call by a plugin.',
              ),
        },
        output: {
          id: z => z.number(),
          url: z => z.string(),
          responsibleSet: z => z.boolean().optional(),
        },
      },
      async handler(ctx) {
        await forwardAction(actions, 'openproject:create-work-package', ctx);
      },
    }),
    createTemplateAction({
      id: 'openproject:add-comment',
      description:
        'Adds a comment to a work package in the OpenProject projects of a catalog entity. OpenProject shows the bot account as its author; the comment starts with the name of the user or plugin behind the request.',
      schema: {
        input: {
          project: z =>
            z.string().min(1).optional().describe(PROJECT_DESCRIPTION),
          comment: z => z.string().trim().min(1).describe('Markdown'),
          entityRef: z => z.string().describe(ENTITY_REF_DESCRIPTION),
          id: z =>
            z.number().int().positive().describe(WORK_PACKAGE_ID_DESCRIPTION),
        },
        output: {
          activityId: z => z.number(),
          url: z => z.string(),
        },
      },
      async handler(ctx) {
        await forwardAction(actions, 'openproject:add-comment', ctx);
      },
    }),
    createTemplateAction({
      id: 'openproject:update-status',
      description:
        'Changes the status of a work package in the OpenProject projects of a catalog entity. The workflow of OpenProject decides which statuses are possible; the error names them.',
      schema: {
        input: {
          project: z =>
            z.string().min(1).optional().describe(PROJECT_DESCRIPTION),
          status: z =>
            z
              .string()
              .min(1)
              .describe('Name of a status that the workflow allows next'),
          entityRef: z => z.string().describe(ENTITY_REF_DESCRIPTION),
          id: z =>
            z.number().int().positive().describe(WORK_PACKAGE_ID_DESCRIPTION),
        },
        output: {
          id: z => z.number(),
          status: z => z.string(),
        },
      },
      async handler(ctx) {
        await forwardAction(actions, 'openproject:update-status', ctx);
      },
    }),
  ];
}
