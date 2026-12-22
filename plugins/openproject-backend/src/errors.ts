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

import type { LoggerService } from '@backstage/backend-plugin-api';
import {
  ConflictError,
  CustomErrorBase,
  InputError,
  NotFoundError,
  toError,
} from '@backstage/errors';
import { OpenProjectApiError } from '@kwkevinchan/backstage-plugin-openproject-common';

/** OpenProject did not give a usable answer. The caller gets a 502. */
export class OpenProjectUnavailableError extends CustomErrorBase {
  name = 'OpenProjectUnavailableError' as const;
  readonly statusCode = 502;
}

/**
 * Turns an error of the OpenProject client into the error for the caller.
 * 401 and 403 are a problem of the bot account and not of the user, so they
 * do not reach the browser as they are.
 *
 * The details go to the log only: Backstage sends the cause of an error to
 * the browser.
 */
export function toUpstreamError(
  error: unknown,
  options: { notFound: string; logger: LoggerService },
): Error {
  // From a request within this one, and logged there.
  if (error instanceof OpenProjectUnavailableError) return error;

  const status =
    error instanceof OpenProjectApiError ? error.statusCode : undefined;
  if (status === 404) return new NotFoundError(options.notFound);

  // What a caller of a write can put right. OpenProject says it best.
  if (error instanceof OpenProjectApiError && error.reason) {
    if (status === 422) return new InputError(error.reason);
    if (status === 409) return new ConflictError(error.reason);
  }

  const message =
    status === 401 || status === 403
      ? 'OpenProject refused the account of Backstage'
      : 'OpenProject could not be read';
  options.logger.error(message, toError(error));
  return new OpenProjectUnavailableError(message);
}
