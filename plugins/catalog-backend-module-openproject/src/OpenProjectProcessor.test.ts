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

import type { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import type { CatalogProcessorResult } from '@backstage/plugin-catalog-node';
import { readOpenProjectConfig } from '@kwkevinchan/backstage-plugin-openproject-common';
import { OpenProjectProcessor } from './OpenProjectProcessor';

const processor = new OpenProjectProcessor({
  config: readOpenProjectConfig(
    new ConfigReader({
      openproject: {
        instances: [{ baseUrl: 'https://op.example.com', token: 'x' }],
      },
    }),
  ),
  namespace: 'default',
});

const relationsOf = async (
  kind: string,
  annotations: Record<string, string>,
  type = 'service',
) => {
  const entity: Entity = {
    apiVersion: 'backstage.io/v1alpha1',
    kind,
    metadata: { name: 'x', annotations },
    spec: { type },
  };
  const results: CatalogProcessorResult[] = [];
  expect(
    await processor.postProcessEntity(entity, undefined, result =>
      results.push(result),
    ),
  ).toBe(entity);
  return results.map(result => {
    if (result.type !== 'relation') throw new Error(result.type);
    const { source, type: name, target } = result.relation;
    return `${source.name} ${name} ${target.kind}:${target.namespace}/${target.name}`;
  });
};

describe('OpenProjectProcessor', () => {
  it.each(['Component', 'System', 'Domain', 'Group', 'User', 'Resource'])(
    'relates a %s to the projects it names',
    async kind => {
      expect(
        await relationsOf(kind, { 'openproject.org/project': 'api, web' }),
      ).toEqual([
        'x trackedIn resource:default/api',
        `api tracks ${kind}:default/x`,
        'x trackedIn resource:default/web',
        `web tracks ${kind}:default/x`,
      ]);
    },
  );

  it('relates a project to its parent and not to itself', async () => {
    const own = { 'openproject.org/project': 'x' };

    expect(await relationsOf('Resource', own, 'openproject-project')).toEqual(
      [],
    );
    expect(
      await relationsOf(
        'Resource',
        { ...own, 'openproject.org/parent-project': 'payments' },
        'openproject-project',
      ),
    ).toEqual([
      'x partOf resource:default/payments',
      'payments hasPart Resource:default/x',
    ]);
  });

  it.each([
    ['no annotation', {}],
    ['a wrong annotation', { 'openproject.org/project': '37' }],
    [
      'another instance',
      { 'openproject.org/project': 'a', 'openproject.org/instance': 'other' },
    ],
  ])('adds nothing for %s', async (_name, annotations) => {
    expect(await relationsOf('Component', annotations as {})).toEqual([]);
  });
});
