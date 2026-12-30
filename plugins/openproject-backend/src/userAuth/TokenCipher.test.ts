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

import { TokenCipher } from './TokenCipher';

const key = (letter: string) => Buffer.alloc(32, letter).toString('base64');

describe('TokenCipher', () => {
  const cipher = new TokenCipher(key('k'));

  it('reads a token only for its owner and with its key', () => {
    const encrypted = cipher.encrypt('secret', 'dana');

    expect(encrypted).not.toContain('secret');
    expect(cipher.decrypt(encrypted, 'dana')).toBe('secret');
    expect(() => cipher.decrypt(encrypted, 'robin')).toThrow();
    expect(() =>
      new TokenCipher(key('x')).decrypt(encrypted, 'dana'),
    ).toThrow();
  });

  it('needs a key of 32 bytes', () => {
    expect(() => new TokenCipher('c2hvcnQ=')).toThrow('32 bytes in base64');
  });
});
