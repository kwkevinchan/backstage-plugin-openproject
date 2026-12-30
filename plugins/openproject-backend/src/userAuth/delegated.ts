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

import type { BackstageCredentials } from '@backstage/backend-plugin-api';
import type { Request } from 'express';

const USER_TOKEN = 'vnd.backstage.user';

const readJson = (part: string): Record<string, unknown> =>
  JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

/**
 * Whether something else than the user sends the request with a token that
 * stands for the user: another plugin, or an agent with a token that says
 * `delegated`. Call it only after the token was verified.
 */
export function isDelegated(
  req: Request,
  credentials: BackstageCredentials,
): boolean {
  if ((credentials.principal as { actor?: unknown }).actor) return true;
  const token = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') ?? '')?.[1];
  const [header, payload, signature] = token?.split('.') ?? [];
  if (!signature) return false;
  try {
    const { typ } = readJson(header);
    const { delegated, obo } = readJson(payload);
    return (
      (typ !== undefined && typ !== USER_TOKEN) ||
      delegated === true ||
      obo !== undefined
    );
  } catch {
    return false;
  }
}
