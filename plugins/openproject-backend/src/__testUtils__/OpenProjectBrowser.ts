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

const FORM = /<form[\s\S]*?<\/form>/g;

const unescapeHtml = (text: string): string =>
  text
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&');

const attribute = (tag: string, name: string): string | undefined => {
  const value = new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];
  return value === undefined ? undefined : unescapeHtml(value);
};

/** As much of a browser as it takes to sign in to OpenProject. */
export class OpenProjectBrowser {
  private readonly cookies = new Map<string, string>();

  constructor(private readonly baseUrl: string) {}

  async signIn(username: string, password: string): Promise<void> {
    const page = await this.open('/login');
    await this.submit(page.html, 'password', { username, password });
  }

  /**
   * Opens the address that Backstage sends a user to, and agrees when
   * OpenProject asks. Returns where OpenProject sends the browser then.
   */
  async authorize(url: string): Promise<{ callback: URL; asked: boolean }> {
    const page = await this.open(url);
    if (page.callback) return { callback: page.callback, asked: false };
    const { callback } = await this.submit(page.html, 'code_challenge');
    if (!callback) throw new Error('OpenProject did not send the browser back');
    return { callback, asked: true };
  }

  /** Sends the form that has the field. */
  private async submit(
    html: string,
    field: string,
    values: Record<string, string> = {},
  ) {
    const form = html.match(FORM)?.find(text => text.includes(`"${field}"`));
    if (!form) throw new Error(`OpenProject shows no form with ${field}`);
    const fields = [...form.matchAll(/<input[^>]*>/g)].flatMap(([tag]) => {
      const name = attribute(tag, 'name');
      return name ? [[name, attribute(tag, 'value') ?? '']] : [];
    });
    return this.open(attribute(form, 'action')!, {
      method: 'POST',
      body: new URLSearchParams({ ...Object.fromEntries(fields), ...values }),
    });
  }

  /** Follows redirects until a page, or until one that leaves OpenProject. */
  private async open(
    address: string,
    init: RequestInit = {},
  ): Promise<{ html: string; callback?: URL }> {
    const url = new URL(address, this.baseUrl);
    if (url.origin !== new URL(this.baseUrl).origin) {
      return { html: '', callback: url };
    }
    const response = await fetch(url, {
      ...init,
      redirect: 'manual',
      headers: {
        cookie: [...this.cookies].map(pair => pair.join('=')).join('; '),
      },
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!;
      this.cookies.set(name, value);
    }
    const location = response.headers.get('location');
    const html = await response.text();
    return location ? this.open(location) : { html };
  }
}
