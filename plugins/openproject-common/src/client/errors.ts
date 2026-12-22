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

import { CustomErrorBase } from '@backstage/errors';

/**
 * An error answer of the OpenProject API.
 *
 * @public
 */
export class OpenProjectApiError extends CustomErrorBase {
  name = 'OpenProjectApiError' as const;

  constructor(
    message: string,
    /** HTTP status of the answer. */
    readonly statusCode: number,
    /** For example `urn:openproject-org:api:v3:errors:NotFound`. */
    readonly errorIdentifier?: string,
    /** What OpenProject says is wrong, made for people. */
    readonly reason?: string,
    /** The fields of the request that are wrong, for example `responsible`. */
    readonly attributes: string[] = [],
  ) {
    super(message);
  }
}
