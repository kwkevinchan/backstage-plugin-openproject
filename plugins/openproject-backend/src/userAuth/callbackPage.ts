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
import type { Response } from 'express';

/**
 * Tells the page that opened the popup, and closes it. A page of another
 * origin that has opened it gets nothing. The script does not change with
 * the answer, so that the policy below can name it.
 */
const SCRIPT = `
const { message, origin } = document.body.dataset;
if (window.opener) window.opener.postMessage(JSON.parse(message), origin);
window.close();
`;
const SCRIPT_HASH = createHash('sha256').update(SCRIPT).digest('base64');

const escapeHtml = (text: string): string =>
  text.replace(
    /[&<>"']/g,
    character => `&#${character.codePointAt(0)!.toString()};`,
  );

/** The page at the end of the authorization in a popup. */
export function sendPopupPage(
  res: Response,
  options: {
    /** Origin of the Backstage app, the only one that gets the message. */
    appOrigin: string;
    /** Why it failed. */
    error?: { code: string; message: string };
  },
): void {
  const { appOrigin, error } = options;
  const message = {
    type: 'openproject-auth',
    status: error ? 'failed' : 'connected',
    code: error?.code,
  };
  const text = error?.message ?? 'OpenProject is connected.';
  sendPage(
    res,
    `<body data-origin="${escapeHtml(appOrigin)}" data-message="${escapeHtml(
      JSON.stringify(message),
    )}">
<p>${escapeHtml(text)} You can close this window.</p>
<script>${SCRIPT}</script>
</body>`,
    { script: true, isError: Boolean(error) },
  );
}

/** The page when the authorization failed without a popup. */
export function sendErrorPage(
  res: Response,
  options: { message: string; backUrl: string },
): void {
  sendPage(
    res,
    `<body>
<p>${escapeHtml(options.message)}</p>
<p><a href="${escapeHtml(options.backUrl)}">Back to Backstage</a></p>
</body>`,
    { script: false, isError: true },
  );
}

function sendPage(
  res: Response,
  body: string,
  options: { script: boolean; isError: boolean },
): void {
  res
    .status(options.isError ? 400 : 200)
    .set({
      'cache-control': 'no-store',
      'content-security-policy': `default-src 'none'; frame-ancestors 'none'; ${
        options.script ? `script-src 'sha256-${SCRIPT_HASH}'` : ''
      }`,
      'referrer-policy': 'no-referrer',
    })
    .type('html')
    .send(
      `<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><title>OpenProject</title></head>\n${body}\n</html>\n`,
    );
}
