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
import type { TranslationFunction } from '@backstage/frontend-plugin-api';
import type { openProjectTranslationRef } from '../translation';

export type Translate = TranslationFunction<typeof openProjectTranslationRef.T>;

/** The errors of the backend that have a translation, by their code. */
const BY_CODE: Record<
  string,
  (t: Translate, params: Record<string, string>) => string
> = {
  account_refused: t => t('backendError.accountRefused'),
  authorization_expired: t => t('backendError.authorizationExpired'),
  change_refused: t => t('backendError.changeRefused'),
  due_date_in_query: t => t('backendError.dueDateInQuery'),
  filter_in_query: (t, { field, operator }) =>
    t('backendError.filterInQuery', { field, operator }),
  no_permission: t => t('backendError.noPermission'),
  not_connected: t => t('backendError.notConnected'),
  not_found: t => t('backendError.notFound'),
  project_not_accessible: (t, { project }) =>
    t('backendError.projectNotAccessible', { project }),
  sign_in_required: t => t('backendError.signInRequired'),
  status_not_allowed: (t, { id, status, allowed }) =>
    allowed
      ? t('backendError.statusNotAllowed', { id, status, allowed })
      : t('backendError.statusNotAllowedNone', { id, status }),
  unconfirmed: t => t('backendError.unconfirmed'),
  unreadable: t => t('backendError.unreadable'),
};

/**
 * What an error says, in the language of the user. One without a code, or
 * with a code of a newer backend, keeps its own message.
 */
export function describeError(t: Translate, error: Error): string {
  const { code = '', params = {} } = ((error as Partial<ResponseError>).cause ??
    {}) as { code?: string; params?: Record<string, string> };
  return BY_CODE[code]?.(t, params) ?? error.message;
}
