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

import { formatDuration } from './format';

describe('formatDuration', () => {
  it.each([
    ['PT2H', '2 h'],
    ['PT2H30M', '2 h 30 min'],
    ['PT1.5H', '1 h 30 min'],
    ['PT45M', '45 min'],
    ['P1DT2H', '26 h'],
    ['PT0S', '0 h'],
    ['later', ''],
    [undefined, ''],
  ])('writes %s as %s', (value, expected) => {
    expect(formatDuration(value)).toBe(expected);
  });
});
