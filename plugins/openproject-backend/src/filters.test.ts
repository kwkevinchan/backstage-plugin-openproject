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

import type { OpenProjectFilter } from '@kwkevinchan/backstage-plugin-openproject-common';
import { buildFilters, readSavedQuery } from './filters';
import { type ListQuery, parseListQuery } from './listQuery';

const statuses = [
  { id: 1, name: 'New', isClosed: false },
  { id: 7, name: 'In progress', isClosed: false },
  { id: 12, name: 'Closed', isClosed: true },
];

const build = (query: Partial<ListQuery>, saved?: OpenProjectFilter[]) =>
  buildFilters({
    projectIds: [36, 37],
    query: { ...parseListQuery({}), ...query },
    saved: saved && { filters: saved, sortBy: [] },
    statuses,
  });

const projects = { field: 'project', operator: '=', values: ['36', '37'] };
const status = (...values: string[]) => ({
  field: 'status',
  operator: '=',
  values,
});

describe('buildFilters', () => {
  it('always limits the projects', () => {
    expect(build({})).toEqual([projects]);
    expect(build({ status: 'all' })).toEqual([projects]);
  });

  it('adds the conditions of the caller', () => {
    expect(
      build({
        status: 'open',
        type: [4],
        assignee: [8],
        version: [17],
        q: 'x',
      }),
    ).toEqual([
      { field: 'subjectOrId', operator: '**', values: ['x'] },
      projects,
      { field: 'type', operator: '=', values: ['4'] },
      { field: 'assignee', operator: '=', values: ['8'] },
      { field: 'version', operator: '=', values: ['17'] },
      status('1', '7'),
    ]);
  });

  it('finds what is overdue only among the open ones', () => {
    const overdue = { field: 'dueDate', operator: '<t-', values: ['1'] };

    expect(build({ overdue: true })).toEqual([
      overdue,
      projects,
      status('1', '7'),
    ]);
    expect(build({ overdue: true, status: [7, 12] })).toEqual([
      overdue,
      projects,
      status('7'),
    ]);
    expect(build({ overdue: true, status: 'closed' })).toBeUndefined();
  });

  it('keeps the filters of a saved query', () => {
    const saved = [
      { field: 'status', operator: 'o', values: [] },
      { field: 'subject', operator: '~', values: ['refund'] },
    ];

    expect(build({ type: [4] }, saved)).toEqual([
      ...saved,
      projects,
      { field: 'type', operator: '=', values: ['4'] },
    ]);
  });

  it.each<[string, string[], number[], string[] | undefined]>([
    ['o', [], [7, 12], ['7']],
    ['c', [], [7, 12], ['12']],
    ['=', ['1', '7'], [7, 12], ['7']],
    ['!', ['7'], [7, 12], ['12']],
    ['*', [], [7, 12], ['7', '12']],
    ['!*', [], [7], undefined],
    ['=', ['1'], [7], undefined],
  ])(
    'narrows a saved status filter %s %j to %j',
    (operator, values, wanted, expected) => {
      expect(
        build({ status: wanted }, [{ field: 'status', operator, values }]),
      ).toEqual(expected && [projects, status(...expected)]);
    },
  );

  it('does not let a saved query leave the projects of the entity', () => {
    const saved = (...values: string[]) => [
      { field: 'project', operator: '=', values },
    ];

    expect(build({}, saved('37', '99'))).toEqual([
      { field: 'project', operator: '=', values: ['37'] },
    ]);
    expect(build({}, saved('99'))).toBeUndefined();
  });

  it.each(['ow', 'o', 'c'])(
    'refuses to combine a saved version filter %s with a version',
    operator => {
      const saved = [{ field: 'version', operator, values: [] }];

      expect(() => build({ version: [17] }, saved)).toThrow(
        `filters version with '${operator}'`,
      );
      expect(build({}, saved)).toEqual([...saved, projects]);
    },
  );

  it('refuses to combine a saved due date with overdue', () => {
    expect(() =>
      build({ overdue: true }, [{ field: 'dueDate', operator: 't' }]),
    ).toThrow('filters by due date itself');
  });
});

describe('readSavedQuery', () => {
  const query = (href: string) => ({
    _type: 'Query',
    id: 1,
    name: 'Bugs',
    _links: { results: { href } },
  });

  it('reads the filters and the order', () => {
    const params = new URLSearchParams({
      filters: JSON.stringify([
        { status: { operator: 'o', values: [] } },
        { type: { operator: '=', values: ['7'] } },
      ]),
      sortBy: JSON.stringify([['id', 'asc']]),
      includeSubprojects: 'true',
    });

    expect(
      readSavedQuery(query(`/api/v3/workspaces/37/work_packages?${params}`)),
    ).toEqual({
      filters: [
        { field: 'status', operator: 'o', values: [] },
        { field: 'type', operator: '=', values: ['7'] },
      ],
      sortBy: [['id', 'asc']],
    });
  });

  it('reads a query without conditions', () => {
    expect(readSavedQuery(query('/api/v3/work_packages'))).toEqual({
      filters: [],
      sortBy: [],
    });
  });
});
