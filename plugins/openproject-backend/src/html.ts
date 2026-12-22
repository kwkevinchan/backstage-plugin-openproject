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

import sanitizeHtml from 'sanitize-html';

const FORMATTING = ['strong', 'b', 'em', 'i', 'del', 's', 'ins', 'sub', 'sup'];

/**
 * The absolute address of a link or picture. OpenProject writes the path of
 * its own pages with its base path. `undefined` for anything but a web or
 * mail address.
 */
function toAbsoluteUrl(
  value: string | undefined,
  baseUrl: string,
): string | undefined {
  // A link within the page makes no sense away from it.
  if (!value || value.startsWith('#') || !URL.canParse(value, baseUrl)) {
    return undefined;
  }
  const url = new URL(value, baseUrl);
  return ['http:', 'https:', 'mailto:'].includes(url.protocol)
    ? url.href
    : undefined;
}

/**
 * Cleans HTML that OpenProject rendered from the text of a user. Only basic
 * text elements are left, without attributes except the address of a link.
 *
 * A picture becomes a link: attachments need a session in OpenProject.
 */
export function cleanHtml(html: string, baseUrl: string): string {
  return sanitizeHtml(html, {
    allowedTags: [
      ...['p', 'br', 'hr', 'blockquote', 'pre', 'code', 'a'],
      ...['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
      ...['ul', 'ol', 'li'],
      ...['table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td'],
      ...FORMATTING,
    ],
    allowedAttributes: { a: ['href', 'target', 'rel'] },
    allowedSchemes: ['http', 'https', 'mailto'],
    transformTags: {
      a: (tagName, { href }) => {
        const url = toAbsoluteUrl(href, baseUrl);
        return {
          tagName,
          attribs: url
            ? { href: url, target: '_blank', rel: 'noopener noreferrer' }
            : ({} as Record<string, string>),
        };
      },
      img: (_tagName, { src, alt }) => {
        const url = toAbsoluteUrl(src, baseUrl);
        const name = alt || decodeFileName(url) || 'attachment';
        return {
          tagName: 'a',
          attribs: url
            ? { href: url, target: '_blank', rel: 'noopener noreferrer' }
            : ({} as Record<string, string>),
          text: `Picture: ${name}`,
        };
      },
    },
  }).trim();
}

/** `content` is the last part of the API path of every attachment. */
function decodeFileName(url: string | undefined): string | undefined {
  const last = url && new URL(url).pathname.split('/').pop();
  if (!last || last === 'content') return undefined;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/** The text of cleaned HTML, with a line for each block. */
export function toPlainText(html: string, maxLength: number): string {
  const text = sanitizeHtml(
    html.replace(/<\/(p|li|h\d|tr|pre|blockquote)>|<br\s*\/?>/g, '$&\n'),
    { allowedTags: [], allowedAttributes: {} },
  )
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}
