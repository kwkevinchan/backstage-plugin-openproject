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

import type { HalProject } from '@kwkevinchan/backstage-plugin-openproject-common';

/**
 * Builds projects from paths of identifiers, from the top: `a/b` is project
 * `b` below `a`. `?` stands for a project that the bot cannot see.
 */
export function projectsOf(...paths: string[]): HalProject[] {
  const ids = new Map(
    paths.map((path, index) => [path.split('/').at(-1)!, index + 1]),
  );
  return paths.map(path => {
    const names = path.split('/');
    const identifier = names.pop()!;
    return {
      _type: 'Project',
      id: ids.get(identifier)!,
      identifier,
      name: identifier.toUpperCase(),
      active: true,
      public: false,
      description: { format: 'markdown', raw: `About ${identifier}`, html: '' },
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
      _links: {
        ancestors: names.map(name => ({
          href:
            name === '?'
              ? 'urn:openproject-org:api:v3:undisclosed'
              : `/api/v3/projects/${ids.get(name)}`,
        })),
      },
    };
  });
}
