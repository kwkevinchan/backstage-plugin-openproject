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

import { nextStatuses } from './FilterBar';

describe('nextStatuses', () => {
  it.each([
    [['open'], ['open', '7'], ['7']],
    [['7'], ['7', '12'], ['7', '12']],
    [['7', '12'], ['7', '12', 'closed'], ['closed']],
    [['open'], ['open', 'all'], ['all']],
    [['7', '12'], ['12'], ['12']],
    [['open'], [], []],
  ])('%j then %j gives %j', (before, after, expected) => {
    expect(nextStatuses(before, after)).toEqual(expected);
  });
});
