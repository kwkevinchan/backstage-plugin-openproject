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

import type { ResponseError } from '@backstage/errors';
import { describeError, type Translate } from './describeError';

/**
 * Whether a change that failed was made for certain not. Without an answer of
 * the backend, or with one of a proxy, it may have been made.
 */
export function isUnconfirmed(error: unknown): boolean {
  const { statusCode, cause } = error as Partial<ResponseError>;
  if (statusCode !== undefined && statusCode < 500) return false;
  return cause?.name !== 'OpenProjectUnavailableError';
}

/** What to tell the user about a change that failed. */
export function describeWriteError(t: Translate, error: Error): string {
  const { cause } = error as Partial<ResponseError>;
  return !isUnconfirmed(error) || cause?.name === 'OpenProjectUnconfirmedError'
    ? describeError(t, error)
    : t('writeError.noAnswer');
}
