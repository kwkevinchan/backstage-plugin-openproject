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
 * One OpenProject server.
 *
 * @public
 */
export interface OpenProjectInstanceConfig {
  name: string;
  /** Without a trailing slash. */
  baseUrl: string;
  /** API token of the bot account. */
  token: string;
  webhookSecret?: string;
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

function readInstance(config: Config): OpenProjectInstanceConfig {
  const baseUrl = config.getString('baseUrl').replace(/\/+$/, '');
  if (
    !/^https?:$/.test(URL.canParse(baseUrl) ? new URL(baseUrl).protocol : '')
  ) {
    throw new Error(
      `Configuration openproject.instances: baseUrl must be an http(s) URL, got '${baseUrl}'`,
    );
  }
  return {
    name: config.getOptionalString('name') ?? 'default',
    baseUrl,
    token: config.getString('token'),
    webhookSecret: config.getOptionalString('webhookSecret'),
    cacheTtlMs: config.has('cacheTtl')
      ? durationToMilliseconds(
          readDurationFromConfig(config, { key: 'cacheTtl' }),
        )
      : 60_000,
    pageSize: readPositiveInteger(config, 'pageSize', 50),
  };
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

  const write = config.getOptionalConfig('write');
  const tree = config.getOptionalConfig('tree');
  const search = config.getOptionalConfig('search');

  return {
    annotationPrefix:
      config.getOptionalString('annotationPrefix') ?? DEFAULT_ANNOTATION_PREFIX,
    instance: readInstance(instances[0]),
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
