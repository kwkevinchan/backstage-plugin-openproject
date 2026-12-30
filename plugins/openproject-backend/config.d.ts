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

import { HumanDuration } from '@backstage/types';

export interface Config {
  /** Configuration of the OpenProject plugins. */
  openproject: {
    /**
     * Prefix of the entity annotations. Default: openproject.org
     */
    annotationPrefix?: string;

    /**
     * The account that OpenProject sees for what a user does in Backstage.
     * With `user`, each user allows Backstage once to act for them, and
     * `userAuth` is required. Default: bot
     */
    identity?: 'bot' | 'user';

    /** The OpenProject servers. Only one is supported for now. */
    instances: Array<{
      /** Name for the instance annotation and the webhook path. Default: default */
      name?: string;
      /** Address of OpenProject for the browser, for example https://openproject.example.com */
      baseUrl: string;
      /**
       * Address of OpenProject for the backend, when it is another one, for
       * example http://openproject:8080. Its host name has to be in
       * OPENPROJECT_ADDITIONAL__HOST__NAMES of OpenProject. Default: baseUrl
       */
      apiBaseUrl?: string;
      /**
       * API token of the bot account. The plugin reads and writes with it.
       * @visibility secret
       */
      token: string;
      /**
       * Secret that OpenProject signs its webhook with. Without it, the plugin
       * takes no webhook.
       * @visibility secret
       */
      webhookSecret?: string;
      /** The OAuth client for `identity: user`. */
      userAuth?: {
        /** For example https://openproject.example.com/oauth/authorize */
        authorizationUrl: string;
        /** For example https://openproject.example.com/oauth/token */
        tokenUrl: string;
        /** For example https://openproject.example.com/oauth/revoke */
        revocationUrl: string;
        clientId: string;
        /** @visibility secret */
        clientSecret: string;
        /** Default: api_v3 */
        scopes?: string[];
        /**
         * Encrypts the tokens in the database. 32 bytes in base64, for
         * example from `openssl rand -base64 32`. Keep it apart from the
         * backups of the database.
         * @visibility secret
         */
        encryptionKey: string;
        /**
         * Keeps the refresh token, so that users do not have to reconnect when
         * their access token expires. Default: false
         */
        storeRefreshToken?: boolean;
        /** Gives up a refresh token that was not used for so many days. Default: 7 */
        refreshIdleDays?: number;
        /** Gives up a refresh token so many days after the user connected. Default: 30 */
        refreshMaxDays?: number;
      };
      /** How long an answer of OpenProject stays in the cache. Default: 60 seconds */
      cacheTtl?: HumanDuration | string;
      /** Highest number of work packages in one response. Default: 50 */
      pageSize?: number;
    }>;

    write?: {
      /**
       * Turns on creating work packages, comments and status changes.
       * Default: false
       */
      enabled?: boolean;
      /** Ids of the backend plugins that may write without a user, for example scaffolder. */
      allowedPlugins?: string[];
    };

    /** The project tree on entity pages. */
    tree?: {
      /**
       * Catalog relations to follow from the entity.
       * Default: hasPart, hasSubcomponent, ownerOf
       */
      relations?: string[];
      /** How many relations to follow in a row. Default: 3 */
      maxDepth?: number;
      /**
       * A node with more projects than this shows numbers, without a list of
       * work packages. Default: 50
       */
      maxProjectsPerQuery?: number;
      /** Entities that get the tree without having the project annotation. */
      showOn?: Array<{
        kind: string;
      }>;
    };

    search?: {
      /**
       * Work packages last changed longer ago than this, and closed, are not indexed.
       * Default: 90
       */
      closedWithinDays?: number;
    };
  };
}
