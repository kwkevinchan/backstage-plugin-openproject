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

import { Config, readDurationFromConfig } from '@backstage/config';
import { durationToMilliseconds } from '@backstage/types';
import { DEFAULT_ANNOTATION_PREFIX } from './annotations';

/**
 * How a user lets Backstage act for them in OpenProject: the OAuth client to
 * sign in with, and how long its tokens are kept.
 *
 * @public
 */
export interface OpenProjectUserAuthConfig {
  authorizationUrl: string;
  tokenUrl: string;
  revocationUrl: string;
  clientId: string;
  clientSecret: string;
  scopes: string[];
  /** 32 bytes in base64. */
  encryptionKey: string;
  storeRefreshToken: boolean;
  /** Without a call for this many days, a refresh token is given up. */
  refreshIdleDays: number;
  /** So many days after the user allowed it, a refresh token is given up. */
  refreshMaxDays: number;
}

/**
 * One OpenProject server.
 *
 * @public
 */
export interface OpenProjectInstanceConfig {
  name: string;
  /** The address for the browser, without a trailing slash. */
  baseUrl: string;
  /** The address for the backend, when it is another one. */
  apiBaseUrl?: string;
  /** API token of the bot account. */
  token: string;
  webhookSecret?: string;
  /** Always there when `identity` is `user`. */
  userAuth?: OpenProjectUserAuthConfig;
  cacheTtlMs: number;
  /** Highest number of work packages in one response. */
  pageSize: number;
}

/**
 * The `openproject` section of the app configuration, with its defaults.
 *
 * @public
 */
export interface OpenProjectConfig {
  annotationPrefix: string;
  /** The account that OpenProject sees for what a user does in Backstage. */
  identity: 'bot' | 'user';
  instance: OpenProjectInstanceConfig;
  write: {
    enabled: boolean;
    /** Ids of the plugins that may write without a user. */
    allowedPlugins: string[];
  };
  tree: {
    /** Catalog relations that the project tree follows. */
    relations: string[];
    maxDepth: number;
    maxProjectsPerQuery: number;
    /** Entities without an annotation that still get the project tree. */
    showOn: { kind: string }[];
  };
  search: {
    closedWithinDays: number;
  };
}

const DEFAULT_TREE_RELATIONS = ['hasPart', 'hasSubcomponent', 'ownerOf'];

function readPositiveInteger(
  config: Config | undefined,
  key: string,
  defaultValue: number,
): number {
  const value = config?.getOptionalNumber(key) ?? defaultValue;
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(
      `Configuration openproject: ${key} must be a positive integer, got ${value}`,
    );
  }
  return value;
}

function readUrl(config: Config, key: string): string {
  const value = config.getString(key).replace(/\/+$/, '');
  if (!/^https?:$/.test(URL.canParse(value) ? new URL(value).protocol : '')) {
    throw new Error(
      `Configuration openproject.instances: ${key} must be an http(s) URL, got '${value}'`,
    );
  }
  return value;
}

function readUserAuth(config: Config): OpenProjectUserAuthConfig {
  return {
    authorizationUrl: readUrl(config, 'authorizationUrl'),
    tokenUrl: readUrl(config, 'tokenUrl'),
    revocationUrl: readUrl(config, 'revocationUrl'),
    clientId: config.getString('clientId'),
    clientSecret: config.getString('clientSecret'),
    scopes: config.getOptionalStringArray('scopes') ?? ['api_v3'],
    encryptionKey: config.getString('encryptionKey'),
    storeRefreshToken: config.getOptionalBoolean('storeRefreshToken') ?? false,
    refreshIdleDays: readPositiveInteger(config, 'refreshIdleDays', 7),
    refreshMaxDays: readPositiveInteger(config, 'refreshMaxDays', 30),
  };
}

function readInstance(
  config: Config,
  identity: OpenProjectConfig['identity'],
): OpenProjectInstanceConfig {
  if (identity === 'user' && !config.has('userAuth')) {
    throw new Error(
      `Configuration openproject.instances: userAuth is required when openproject.identity is 'user'`,
    );
  }
  return {
    name: config.getOptionalString('name') ?? 'default',
    baseUrl: readUrl(config, 'baseUrl'),
    apiBaseUrl: config.has('apiBaseUrl')
      ? readUrl(config, 'apiBaseUrl')
      : undefined,
    token: config.getString('token'),
    webhookSecret: config.getOptionalString('webhookSecret'),
    userAuth:
      identity === 'user'
        ? readUserAuth(config.getConfig('userAuth'))
        : undefined,
    cacheTtlMs: config.has('cacheTtl')
      ? durationToMilliseconds(
          readDurationFromConfig(config, { key: 'cacheTtl' }),
        )
      : 60_000,
    pageSize: readPositiveInteger(config, 'pageSize', 50),
  };
}

function readIdentity(config: Config): OpenProjectConfig['identity'] {
  const identity = config.getOptionalString('identity') ?? 'bot';
  if (identity !== 'bot' && identity !== 'user') {
    throw new Error(
      `Configuration openproject.identity must be 'bot' or 'user', got '${identity}'`,
    );
  }
  return identity;
}

/**
 * Reads the `openproject` section from the root configuration.
 *
 * @throws Error when the section is missing or invalid. `instances` is a list
 * so that more servers can be supported later; for now it takes exactly one.
 *
 * @public
 */
export function readOpenProjectConfig(rootConfig: Config): OpenProjectConfig {
  const config = rootConfig.getConfig('openproject');
  const instances = config.getConfigArray('instances');
  if (instances.length !== 1) {
    throw new Error(
      `Configuration openproject.instances supports exactly one instance, got ${instances.length}`,
    );
  }

  const identity = readIdentity(config);
  const write = config.getOptionalConfig('write');
  const tree = config.getOptionalConfig('tree');
  const search = config.getOptionalConfig('search');

  return {
    annotationPrefix:
      config.getOptionalString('annotationPrefix') ?? DEFAULT_ANNOTATION_PREFIX,
    identity,
    instance: readInstance(instances[0], identity),
    write: {
      enabled: write?.getOptionalBoolean('enabled') ?? false,
      allowedPlugins: write?.getOptionalStringArray('allowedPlugins') ?? [],
    },
    tree: {
      relations:
        tree?.getOptionalStringArray('relations') ?? DEFAULT_TREE_RELATIONS,
      maxDepth: readPositiveInteger(tree, 'maxDepth', 3),
      maxProjectsPerQuery: readPositiveInteger(tree, 'maxProjectsPerQuery', 50),
      showOn: (tree?.getOptionalConfigArray('showOn') ?? []).map(item => ({
        kind: item.getString('kind'),
      })),
    },
    search: {
      closedWithinDays: readPositiveInteger(search, 'closedWithinDays', 90),
    },
  };
}
