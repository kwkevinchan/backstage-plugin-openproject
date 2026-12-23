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
import { z } from 'zod';

/** Which statuses to list: a group of them, or their ids. */
export type StatusFilter = 'open' | 'closed' | 'all' | number[];

/** What a caller asks for, read from the query string. */
export interface ListQuery {
  /** Missing means the default: that of the saved query, or open ones. */
  status?: StatusFilter;
  type: number[];
  assignee: number[];
  version: number[];
  /** Part of the subject, or an id. */
  q?: string;
  /** Only open work packages with a due date in the past. */
  overdue: boolean;
  /** Limits the scope to one of its projects. */
  project?: string;
  /** Extends the scope to the projects below, as the catalog knows them. */
  includeSubprojects: boolean;
  /** Takes the project tree as the scope. */
  tree: boolean;
  /** A node of the tree, to limit the scope to it and what is below. */
  node?: string;
  /** Page number, starts at 1. */
  offset: number;
  pageSize?: number;
}

const list = z
  .union([z.string(), z.array(z.string())])
  .transform(value => [value].flat().flatMap(item => item.split(',')));

const ids = list.pipe(
  z.array(
    z
      .string()
      .regex(/^[1-9]\d{0,9}$/, 'must be a list of ids')
      .transform(Number),
  ),
);

const flag = z
  .enum(['true', 'false'])
  .default('false')
  .transform(value => value === 'true');

const schema = z.object({
  status: z.union([z.enum(['open', 'closed', 'all']), ids]).optional(),
  type: ids.default([]),
  assignee: ids.default([]),
  version: ids.default([]),
  q: z.string().trim().max(200).optional(),
  overdue: flag,
  project: z.string().min(1).optional(),
  includeSubprojects: flag,
  tree: flag,
  node: z.string().min(1).optional(),
  offset: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).optional(),
});

/** Reads the parameters that the summary and the list have in common. */
export function parseListQuery(query: unknown): ListQuery {
  const result = schema.safeParse(query);
  if (!result.success) {
    const { path, message } = result.error.issues[0];
    throw new InputError(`Invalid parameter ${path.join('.')}: ${message}`);
  }
  return { ...result.data, q: result.data.q || undefined };
}

/** Reads the id of a work package from a path. */
export function parseId(value: string): number {
  if (!/^[1-9]\d{0,9}$/.test(value)) {
    throw new InputError(`'${value}' is not the id of a work package`);
  }
  return Number(value);
}
