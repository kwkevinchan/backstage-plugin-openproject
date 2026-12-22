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

import { halEmbedded, halLink, halLinkId, type HalResource } from './hal';

const resource: HalResource = {
  _type: 'WorkPackage',
  _links: {
    assignee: { href: '/api/v3/users/6', title: 'Dana Miller' },
    responsible: { href: null },
    targetVersions: [
      { href: '/api/v3/versions/14', title: '2.0' },
      { href: '/api/v3/versions/15', title: '2.1' },
    ],
    watchers: [],
  },
  _embedded: {
    status: { _type: 'Status', _links: {} },
    total: 3,
  },
};

describe('halLink', () => {
  it('returns a link, or the first one of a list', () => {
    expect(halLink(resource, 'assignee')).toEqual({
      href: '/api/v3/users/6',
      title: 'Dana Miller',
    });
    expect(halLink(resource, 'targetVersions')?.title).toBe('2.0');
  });

  it.each(['responsible', 'watchers', 'missing'])(
    'returns undefined for the empty relation %s',
    rel => {
      expect(halLink(resource, rel)).toBeUndefined();
    },
  );
});

describe('halLinkId', () => {
  it.each([
    ['/api/v3/users/6', 6],
    ['/openproject/api/v3/users/6', 6],
    ['/api/v3/projects/6?x=1', 6],
    ['urn:openproject-org:api:v3:undisclosed', undefined],
    ['/api/v3/queries/default', undefined],
    [null, undefined],
  ])('reads %s', (href, id) => {
    expect(halLinkId({ href })).toBe(id);
  });
});

describe('halEmbedded', () => {
  it('returns only resources', () => {
    expect(halEmbedded(resource, 'status')).toEqual({
      _type: 'Status',
      _links: {},
    });
    expect(halEmbedded(resource, 'total')).toBeUndefined();
    expect(halEmbedded(resource, 'type')).toBeUndefined();
  });
});
