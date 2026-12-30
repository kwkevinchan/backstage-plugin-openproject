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

/** A message with the code that the page finds its translation by. */
interface CodedMessage {
  code: string;
  message: string;
}

export const ACCOUNT_REFUSED: CodedMessage = {
  code: 'account_refused',
  message: 'OpenProject refused the account of Backstage',
};
const CHANGE_REFUSED: CodedMessage = {
  code: 'change_refused',
  message: 'OpenProject refused the change',
};
export const UNREADABLE: CodedMessage = {
  code: 'unreadable',
  message: 'OpenProject could not be read',
};

/**
 * Adds a code to an error, and the values in its message. Backstage sends
 * both to the browser, where the page says the same in the language of the
 * user. It shows the message of an error without a code as it is.
 */
export const withCode = <T extends Error>(
  error: T,
  code: string,
  params?: Record<string, string>,
): T => Object.assign(error, { code, ...(params && { params }) });

/** OpenProject did not give a usable answer. The caller gets a 502. */
export class OpenProjectUnavailableError extends CustomErrorBase {
  name = 'OpenProjectUnavailableError' as const;
  readonly statusCode = 502;
  readonly code: string;

  constructor({ code, message }: CodedMessage) {
    super(message);
    this.code = code;
  }
}

/**
 * A change was sent, but OpenProject did not say what became of it. The page
 * knows this error by its name.
 */
export class OpenProjectUnconfirmedError extends CustomErrorBase {
  name = 'OpenProjectUnconfirmedError' as const;
  readonly statusCode = 502;
  readonly code = 'unconfirmed';

  constructor() {
    super(
      'OpenProject did not confirm the change, so it may have been made. Check the work packages before you send it again.',
    );
  }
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
  options: {
    /** Says what was not found, when it has a name. */
    notFound?: string;
    /** For an error that the caller can do nothing about. */
    unusable?: CodedMessage;
    logger: LoggerService;
  },
): Error {
  // From a request within this one, and logged there.
  if (
    error instanceof OpenProjectUnavailableError ||
    error instanceof NotFoundError
  ) {
    return error;
  }

  const status =
    error instanceof OpenProjectApiError ? error.statusCode : undefined;
  if (status === 404) {
    return options.notFound === undefined
      ? withCode(new NotFoundError('Not found in OpenProject'), 'not_found')
      : new NotFoundError(options.notFound);
  }

  // What a caller of a write can put right. OpenProject says it best.
  if (error instanceof OpenProjectApiError && error.reason) {
    if (status === 422) return new InputError(error.reason);
    if (status === 409) return new ConflictError(error.reason);
  }

  const text =
    status === 401 || status === 403
      ? ACCOUNT_REFUSED
      : options.unusable ?? UNREADABLE;
  options.logger.error(text.message, toError(error));
  return new OpenProjectUnavailableError(text);
}

/**
 * The same for the request that makes a change. Only an answer that refuses
 * it tells that nothing changed; without one, or with a failure of the server
 * or of a proxy, nobody knows.
 */
export function toWriteError(error: unknown, logger: LoggerService): Error {
  if (error instanceof OpenProjectApiError && error.statusCode < 500) {
    return toUpstreamError(error, { unusable: CHANGE_REFUSED, logger });
  }
  logger.error('OpenProject did not confirm a change', toError(error));
  return new OpenProjectUnconfirmedError();
}
