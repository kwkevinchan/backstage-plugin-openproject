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

import { projectEntityName, projectEntityRef } from './projectEntityRef';

describe('projectEntityName', () => {
  it.each(['payment-api', 'PAY', 'a_b-c', '2026', 'x'.repeat(63)])(
    'keeps %s',
    identifier => {
      expect(projectEntityName(identifier)).toBe(identifier);
    },
  );

  it.each([
    'x'.repeat(64),
    'x'.repeat(100),
    'payment-',
    '-payment',
    '_',
    'ä b',
  ])('makes a valid name of %s', async identifier => {
    const name = projectEntityName(identifier);

    expect(name).toMatch(/^[a-z0-9]([-\w.]*[a-z0-9])?$/i);
    expect(name.length).toBeLessThanOrEqual(63);
  });

  it('does not give two projects the same name', () => {
    const start = 'x'.repeat(70);

    expect(projectEntityName(`${start}a`)).not.toBe(
      projectEntityName(`${start}b`),
    );
    expect(projectEntityName('payment-')).not.toBe(
      projectEntityName('payment'),
    );
  });
});

it('makes a reference in the namespace', () => {
  expect(projectEntityRef('PAY', 'projects')).toBe('resource:projects/pay');
});
