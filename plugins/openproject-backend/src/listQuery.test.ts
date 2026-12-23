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

import { parseListQuery } from './listQuery';

describe('parseListQuery', () => {
  it('has defaults', () => {
    expect(parseListQuery({})).toEqual({
      type: [],
      assignee: [],
      version: [],
      overdue: false,
      includeSubprojects: false,
      tree: false,
      offset: 1,
    });
  });

  it('reads repeated and comma-separated ids', () => {
    expect(
      parseListQuery({
        status: ['1', '7'],
        type: '4,7',
        assignee: '8',
        version: '17',
        q: '  refund ',
        overdue: 'true',
        project: 'payment-api',
        includeSubprojects: 'true',
        offset: '3',
        pageSize: '50',
      }),
    ).toEqual({
      status: [1, 7],
      type: [4, 7],
      assignee: [8],
      version: [17],
      q: 'refund',
      overdue: true,
      project: 'payment-api',
      includeSubprojects: true,
      tree: false,
      offset: 3,
      pageSize: 50,
    });
  });

  it.each(['open', 'closed', 'all'])('reads the status group %s', status => {
    expect(parseListQuery({ status }).status).toBe(status);
  });

  it.each([
    [{ status: 'new' }, 'Invalid parameter status'],
    [{ type: '4,x' }, 'Invalid parameter type.1: must be a list of ids'],
    [{ offset: '0' }, 'Invalid parameter offset'],
    [{ pageSize: 'all' }, 'Invalid parameter pageSize'],
    [{ overdue: 'yes' }, 'Invalid parameter overdue'],
  ])('rejects %j', (query, message) => {
    expect(() => parseListQuery(query)).toThrow(message);
  });
});
