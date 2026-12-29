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
import type {
  HalQuery,
  OpenProjectFilter,
  OpenProjectListOptions,
  StatusDto,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { halLink } from '@kwkevinchan/backstage-plugin-openproject-common';
import { withCode } from './errors';
import type { ListQuery, StatusFilter } from './listQuery';

/** The filters and the order of a saved query. */
export type SavedQuery = Required<
  Pick<OpenProjectListOptions, 'filters' | 'sortBy'>
>;

/**
 * Reads the filters and the order of a saved query from its `results` link,
 * where they already have the form of the query parameters.
 */
export function readSavedQuery(query: HalQuery): SavedQuery {
  const params = new URL(
    halLink(query, 'results')?.href ?? '',
    'http://openproject',
  ).searchParams;
  const filters: Record<string, Omit<OpenProjectFilter, 'field'>>[] =
    JSON.parse(params.get('filters') ?? '[]');
  return {
    filters: filters.flatMap(filter =>
      Object.entries(filter).map(([field, condition]) => ({
        field,
        operator: condition.operator,
        values: condition.values,
      })),
    ),
    sortBy: JSON.parse(params.get('sortBy') ?? '[]'),
  };
}

const statusIds = (filter: StatusFilter, statuses: StatusDto[]): number[] => {
  if (Array.isArray(filter)) return filter;
  return statuses
    .filter(
      ({ isClosed }) => filter === 'all' || isClosed === (filter === 'closed'),
    )
    .map(({ id }) => id);
};

/** The ids that a filter of a saved query lets through. */
function restrictIds(
  ids: number[],
  { field, operator, values = [] }: OpenProjectFilter,
  statuses: StatusDto[],
): number[] {
  const inValues = (id: number) => values.includes(String(id));
  const isClosed = (id: number) =>
    statuses.some(status => status.id === id && status.isClosed);
  // Versions have these operators too, but there they mean open versions.
  if (field === 'status' && operator === 'o') {
    return ids.filter(id => !isClosed(id));
  }
  if (field === 'status' && operator === 'c') return ids.filter(isClosed);
  switch (operator) {
    case '=':
      return ids.filter(inValues);
    case '!':
      return ids.filter(id => !inValues(id));
    case '*':
      return ids;
    case '!*':
      return [];
    default:
      throw withCode(
        new InputError(
          `The saved query filters ${field} with '${operator}', which cannot be combined with another ${field} filter`,
        ),
        'filter_in_query',
        { field, operator },
      );
  }
}

/** True when the overdue ones can be filtered within the saved query. */
export const canFilterOverdue = (saved: SavedQuery | undefined): boolean =>
  !saved?.filters.some(({ field }) => field === 'dueDate');

/**
 * Builds the filters of a request: the projects, the conditions of the
 * caller and those of the saved query. Returns `undefined` when nothing can
 * match.
 *
 * OpenProject keeps only the last of two filters of the same field. The
 * caller may narrow a saved query but not leave it, so two such filters are
 * reduced to one here.
 */
export function buildFilters(options: {
  projectIds: number[];
  query: ListQuery;
  saved?: SavedQuery;
  statuses: StatusDto[];
}): OpenProjectFilter[] | undefined {
  const { projectIds, query, saved, statuses } = options;

  const wanted = new Map<string, number[]>([['project', projectIds]]);
  if (query.type.length) wanted.set('type', query.type);
  if (query.assignee.length) wanted.set('assignee', query.assignee);
  if (query.version.length) wanted.set('version', query.version);
  if (query.status && query.status !== 'all') {
    wanted.set('status', statusIds(query.status, statuses));
  }

  const conditions: OpenProjectFilter[] = [...(saved?.filters ?? [])];
  if (query.q) {
    conditions.push({
      field: 'subjectOrId',
      operator: '**',
      values: [query.q],
    });
  }
  if (query.overdue) {
    if (!canFilterOverdue(saved)) {
      throw withCode(
        new InputError(
          'The saved query filters by due date itself, so it cannot be limited to overdue work packages',
        ),
        'due_date_in_query',
      );
    }
    wanted.set(
      'status',
      statusIds('open', statuses).filter(
        id => wanted.get('status')?.includes(id) ?? true,
      ),
    );
    // One day ago or earlier.
    conditions.push({ field: 'dueDate', operator: '<t-', values: ['1'] });
  }

  const filters: OpenProjectFilter[] = [];
  for (const condition of conditions) {
    const ids = wanted.get(condition.field);
    if (ids) wanted.set(condition.field, restrictIds(ids, condition, statuses));
    else filters.push(condition);
  }
  for (const [field, ids] of wanted) {
    if (ids.length === 0) return undefined;
    filters.push({ field, operator: '=', values: ids.map(String) });
  }
  return filters;
}
