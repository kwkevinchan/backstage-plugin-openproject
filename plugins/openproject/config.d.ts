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

export interface Config {
  openproject?: {
    /**
     * Prefix of the entity annotations. Default: openproject.org
     * @visibility frontend
     */
    annotationPrefix?: string;

    /**
     * With `user`, the pages ask each user to connect their OpenProject
     * account. Default: bot
     * @visibility frontend
     */
    identity?: 'bot' | 'user';

    write?: {
      /**
       * Shows the buttons and fields that change work packages. Default: false
       * @visibility frontend
       */
      enabled?: boolean;
    };

    tree?: {
      /**
       * Entities that get the project tree without having the project annotation.
       * @deepVisibility frontend
       */
      showOn?: Array<{
        kind: string;
      }>;
    };
  };
}
