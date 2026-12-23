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

import { readListState, toBackendQuery, writeListState } from './listState';

const read = (search: string) => readListState(new URLSearchParams(search));

describe('list state', () => {
  it('survives the way through the address', () => {
    const state = {
      status: ['1', '7'],
      type: ['4'],
      assignee: ['8'],
      version: ['17'],
      q: 'refund',
      overdue: true,
      includeSubprojects: true,
      page: 3,
      pageSize: 50,
    };

    expect(readListState(writeListState(state))).toEqual(state);
  });

  it('leaves the defaults out and keeps other parameters', () => {
    const state = read('page=1&pageSize=20&status=&q=');

    expect(
      writeListState(state, new URLSearchParams('other=x&type=4')).toString(),
    ).toBe('other=x');
  });

  it('ignores what is not a page', () => {
    expect(read('page=-1&pageSize=abc')).toMatchObject({
      page: 1,
      pageSize: 20,
    });
  });

  it('asks the backend for a page', () => {
    expect(toBackendQuery(read('status=1,7&page=2'), {}).toString()).toBe(
      'status=1%2C7&offset=2&pageSize=20',
    );
  });
});
