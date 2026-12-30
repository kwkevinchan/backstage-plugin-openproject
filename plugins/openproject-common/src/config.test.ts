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

import { ConfigReader } from '@backstage/config';
import { readOpenProjectConfig } from './config';

const instance = {
  baseUrl: 'https://openproject.example.com/',
  token: 'secret',
};
const read = (openproject: object) =>
  readOpenProjectConfig(new ConfigReader({ openproject } as any));

describe('readOpenProjectConfig', () => {
  it('fills in the defaults', () => {
    expect(read({ instances: [instance] })).toEqual({
      annotationPrefix: 'openproject.org',
      identity: 'bot',
      instance: {
        name: 'default',
        baseUrl: 'https://openproject.example.com',
        token: 'secret',
        webhookSecret: undefined,
        cacheTtlMs: 60_000,
        pageSize: 50,
      },
      write: { enabled: false, allowedPlugins: [] },
      tree: {
        relations: ['hasPart', 'hasSubcomponent', 'ownerOf'],
        maxDepth: 3,
        maxProjectsPerQuery: 50,
        showOn: [],
      },
      search: { closedWithinDays: 90 },
    });
  });

  it('reads every option', () => {
    expect(
      read({
        annotationPrefix: 'op.example.com',
        instances: [
          {
            ...instance,
            name: 'company',
            webhookSecret: 'hook',
            cacheTtl: { minutes: 2 },
            pageSize: 100,
          },
        ],
        write: { enabled: true, allowedPlugins: ['scaffolder'] },
        tree: {
          relations: ['hasPart'],
          maxDepth: 5,
          maxProjectsPerQuery: 10,
          showOn: [{ kind: 'system' }, { kind: 'group' }],
        },
        search: { closedWithinDays: 30 },
      }),
    ).toEqual({
      annotationPrefix: 'op.example.com',
      identity: 'bot',
      instance: {
        name: 'company',
        baseUrl: 'https://openproject.example.com',
        token: 'secret',
        webhookSecret: 'hook',
        cacheTtlMs: 120_000,
        pageSize: 100,
      },
      write: { enabled: true, allowedPlugins: ['scaffolder'] },
      tree: {
        relations: ['hasPart'],
        maxDepth: 5,
        maxProjectsPerQuery: 10,
        showOn: [{ kind: 'system' }, { kind: 'group' }],
      },
      search: { closedWithinDays: 30 },
    });
  });

  it.each([
    [{ instances: [] }, 'supports exactly one instance, got 0'],
    [
      { instances: [instance, { ...instance, name: 'second' }] },
      'supports exactly one instance, got 2',
    ],
    [
      { instances: [{ ...instance, baseUrl: 'openproject.example.com' }] },
      'baseUrl must be an http(s) URL',
    ],
    [
      { instances: [{ ...instance, pageSize: 0 }] },
      'pageSize must be a positive integer',
    ],
    [
      { instances: [instance], tree: { maxDepth: 1.5 } },
      'maxDepth must be a positive integer',
    ],
    [
      { instances: [instance], identity: 'user' },
      "userAuth is required when openproject.identity is 'user'",
    ],
    [
      { instances: [instance], identity: 'person' },
      "identity must be 'bot' or 'user'",
    ],
    [
      { instances: [{ ...instance, userAuth: {} }], identity: 'user' },
      'authorizationUrl',
    ],
  ])('rejects %j', (config, message) => {
    expect(() => read(config)).toThrow(message);
  });

  it('needs the section', () => {
    expect(() => readOpenProjectConfig(new ConfigReader({}))).toThrow(
      "Missing required config value at 'openproject'",
    );
  });
});
