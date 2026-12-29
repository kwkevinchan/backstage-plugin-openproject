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

import { InputError } from '@backstage/errors';
import { z } from 'zod/v3';

/*
 * What a caller sends to change something. The routes and the actions share
 * these. They are of zod 3, which the actions registry takes.
 */

const project = z
  .string()
  .min(1)
  .optional()
  .describe(
    'Identifier of the OpenProject project. Needed when the entity names several projects, or for a subproject.',
  );

export const createWorkPackageSchema = z.object({
  project,
  subject: z.string().trim().min(1).max(255).describe('Title'),
  description: z.string().optional().describe('Markdown'),
  type: z
    .string()
    .min(1)
    .optional()
    .describe(
      'Name of a type that the project uses. Default: Task, or what OpenProject chooses when the project has no Task',
    ),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD')
    .optional()
    .describe('YYYY-MM-DD'),
  notify: z
    .boolean()
    .optional()
    .describe('Lets OpenProject notify people. Default: true'),
});

export const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(255),
  identifier: z
    .string()
    .min(1)
    .max(100)
    .describe(
      'Lower case letters, digits, dashes and underscores. This is the value of the annotation openproject.org/project.',
    ),
  parent: z
    .string()
    .min(1)
    .optional()
    .describe('Identifier of the project above it'),
  description: z.string().optional().describe('Markdown'),
});

export const addCommentSchema = z.object({
  project,
  comment: z.string().trim().min(1).describe('Markdown'),
});

export const updateStatusSchema = z.object({
  project,
  status: z
    .string()
    .min(1)
    .describe('Name of a status that the workflow allows next'),
});

export function parseBody<T extends z.ZodTypeAny>(
  schema: T,
  body: unknown,
): z.output<T> {
  const result = schema.safeParse(body ?? {});
  if (!result.success) {
    const { path, message } = result.error.issues[0];
    throw new InputError(`Invalid ${path.join('.') || 'body'}: ${message}`);
  }
  return result.data;
}
