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

import { createHash } from 'node:crypto';
import { stringifyEntityRef } from '@backstage/catalog-model';

const MAX_LENGTH = 63;
const HASH_LENGTH = 8;

/**
 * The entity name for a project identifier. OpenProject allows longer
 * identifiers than the catalog, and some with a sign at the end. Those get a
 * part of a hash, so that two of them cannot end up with the same name.
 */
export function projectEntityName(identifier: string): string {
  if (
    identifier.length <= MAX_LENGTH &&
    /^[a-z0-9]([-\w.]*[a-z0-9])?$/i.test(identifier)
  ) {
    return identifier;
  }
  const hash = createHash('sha256')
    .update(identifier)
    .digest('hex')
    .slice(0, HASH_LENGTH);
  const start = identifier
    .replace(/[^-\w.]/g, '-')
    .replace(/^[^a-z0-9]+/i, '')
    .slice(0, MAX_LENGTH - HASH_LENGTH - 1);
  return `${start}-${hash}`.replace(/^-/, '');
}

export const projectEntityRef = (
  identifier: string,
  namespace: string,
): string =>
  stringifyEntityRef({
    kind: 'Resource',
    namespace,
    name: projectEntityName(identifier),
  });
