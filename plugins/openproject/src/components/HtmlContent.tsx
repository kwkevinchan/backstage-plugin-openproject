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

import { useMemo } from 'react';
import DOMPurify from 'dompurify';
import styles from './drawer.module.css';

/**
 * Text that was formatted in OpenProject. The backend has cleaned it already;
 * the browser does it once more, because it is what runs a script.
 */
export function HtmlContent({ html }: { html: string }) {
  const clean = useMemo(
    // Links lead to OpenProject and open in a new tab.
    () => DOMPurify.sanitize(html, { ADD_ATTR: ['target'] }),
    [html],
  );
  return (
    <div
      className={styles.html}
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  );
}
