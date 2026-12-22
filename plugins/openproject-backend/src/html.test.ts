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

import { cleanHtml } from './html';

const clean = (html: string) => cleanHtml(html, 'https://op.example.com/op');

describe('cleanHtml', () => {
  it.each([
    ['a script', '<p>a</p><script>alert(1)</script>', '<p>a</p>'],
    ['an event handler', '<p onclick="alert(1)">a</p>', '<p>a</p>'],
    ['a style', '<p style="position:fixed" class="x">a</p>', '<p>a</p>'],
    ['a script address', '<a href="javascript:alert(1)">a</a>', '<a>a</a>'],
    ['a frame', '<iframe src="https://evil.example"></iframe>a', 'a'],
    ['a link within the page', '<a href="#top">a</a>', '<a>a</a>'],
    ['a form', '<form action="/x"><input name="y">a</form>', 'a'],
  ])('removes %s', (_name, html, expected) => {
    expect(clean(html)).toBe(expected);
  });

  it('keeps formatting and tables', () => {
    const html =
      '<h2>A</h2><ul><li><strong>b</strong></li></ul><table><tbody><tr><td>c</td></tr></tbody></table>';

    expect(clean(html)).toBe(html);
  });

  it('completes links and opens them in a new tab', () => {
    const attributes = 'target="_blank" rel="noopener noreferrer"';

    expect(clean('<a href="/op/work_packages/1">a</a>')).toBe(
      `<a href="https://op.example.com/op/work_packages/1" ${attributes}>a</a>`,
    );
    expect(clean('<a href="https://example.org/">a</a>')).toBe(
      `<a href="https://example.org/" ${attributes}>a</a>`,
    );
  });

  it.each([
    ['alt="Diagram"', 'Diagram'],
    ['', 'attachment'],
  ])('replaces a picture %s with a link', (alt, name) => {
    const html = clean(
      `<img ${alt} src="/op/api/v3/attachments/7/content" onerror="alert(1)">`,
    );

    expect(html).toBe(
      `<a href="https://op.example.com/op/api/v3/attachments/7/content" target="_blank" rel="noopener noreferrer">Picture: ${name}</a>`,
    );
  });

  it('escapes the name of a picture', () => {
    expect(
      clean('<img src="/a.png" alt="&lt;script&gt;x&lt;/script&gt;">'),
    ).not.toContain('<script');
  });
});
