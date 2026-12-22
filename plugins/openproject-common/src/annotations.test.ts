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

import {
  hasOpenProjectAnnotation,
  readOpenProjectEntityRef,
} from './annotations';

const entity = (annotations?: Record<string, string>) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Group',
  metadata: { name: 'payments-team', annotations },
});

describe('readOpenProjectEntityRef', () => {
  it.each([
    [undefined],
    [{ 'openproject.org/query-id': '128' }],
    [{ 'openproject.org/project': ' , ' }],
  ])('returns undefined without a project: %j', annotations => {
    expect(readOpenProjectEntityRef(entity(annotations))).toBeUndefined();
    expect(hasOpenProjectAnnotation(entity(annotations))).toBe(false);
  });

  it('reads all annotations', () => {
    const annotations = {
      'openproject.org/project': 'payment-gateway',
      'openproject.org/query-id': '128',
      'openproject.org/instance': 'default',
    };

    expect(readOpenProjectEntityRef(entity(annotations))).toEqual({
      projects: ['payment-gateway'],
      queryId: 128,
      instance: 'default',
    });
    expect(hasOpenProjectAnnotation(entity(annotations))).toBe(true);
  });

  it('reads a list of projects without duplicates', () => {
    expect(
      readOpenProjectEntityRef(
        entity({
          'openproject.org/project': 'payment-api, payment-web,payment-api',
        }),
      ),
    ).toEqual({ projects: ['payment-api', 'payment-web'] });
  });

  it('uses another prefix', () => {
    const annotated = entity({ 'op.example.com/project': 'payments' });

    expect(readOpenProjectEntityRef(annotated)).toBeUndefined();
    expect(readOpenProjectEntityRef(annotated, 'op.example.com')).toEqual({
      projects: ['payments'],
    });
  });

  it.each([
    [
      { 'openproject.org/project': 'payment-api,42' },
      "has the numeric id '42'",
    ],
    [
      {
        'openproject.org/project': 'payment-api,payment-web',
        'openproject.org/query-id': '128',
      },
      'needs exactly one project',
    ],
    [
      {
        'openproject.org/project': 'payment-api',
        'openproject.org/query-id': 'open-bugs',
      },
      "must be the number of an OpenProject query, got 'open-bugs'",
    ],
  ])('rejects %j', (annotations, message) => {
    expect(() =>
      readOpenProjectEntityRef(entity(annotations as Record<string, string>)),
    ).toThrow(message);
  });
});
