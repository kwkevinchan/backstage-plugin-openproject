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

/**
 * The parts of HAL+JSON that OpenProject uses. The types hold what the
 * plugins read, not everything the API returns.
 */

/**
 * A HAL link. OpenProject sends `href: null` for an empty value, and
 * `urn:openproject-org:api:v3:undisclosed` for a resource that the token
 * cannot see.
 *
 * @public
 */
export interface HalLink {
  href: string | null;
  title?: string;
}

/**
 * Any resource of the API.
 *
 * @public
 */
export interface HalResource {
  _type: string;
  _links: Record<string, HalLink | HalLink[] | undefined>;
  _embedded?: Record<string, unknown>;
}

/**
 * One page of a collection.
 *
 * @public
 */
export interface HalCollection<T> extends HalResource {
  total: number;
  count: number;
  pageSize?: number;
  /** Page number, starts at 1. */
  offset?: number;
  _embedded: { elements: T[] };
}

/**
 * A text with its rendered form.
 *
 * @public
 */
export interface HalFormattable {
  format: string;
  raw: string | null;
  html: string;
}

/**
 * A project of `/api/v3/projects`.
 *
 * @public
 */
export interface HalProject extends HalResource {
  id: number;
  identifier: string;
  name: string;
  active: boolean;
  public: boolean;
  description?: HalFormattable;
  createdAt: string;
  updatedAt: string;
}

/**
 * A work package.
 *
 * @public
 */
export interface HalWorkPackage extends HalResource {
  id: number;
  /** Goes up with each change. */
  lockVersion: number;
  subject: string;
  description?: HalFormattable;
  startDate?: string | null;
  dueDate?: string | null;
  /** Date of a milestone, which has no start and due date. */
  date?: string | null;
  percentageDone?: number | null;
  /** ISO 8601 duration. Only there when the token may see time entries. */
  spentTime?: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * A page of work packages, with the counts of `groupBy` when it was asked for.
 *
 * @public
 */
export interface HalWorkPackageCollection
  extends HalCollection<HalWorkPackage> {
  groups?: {
    value: string | null;
    count: number;
    _links: { valueLink?: HalLink[] };
  }[];
}

/**
 * A status of work packages.
 *
 * @public
 */
export interface HalStatus extends HalResource {
  id: number;
  name: string;
  isClosed: boolean;
  color?: string | null;
}

/**
 * A type of work packages.
 *
 * @public
 */
export interface HalType extends HalResource {
  id: number;
  name: string;
}

/**
 * A version of a project.
 *
 * @public
 */
export interface HalVersion extends HalResource {
  id: number;
  name: string;
  status: 'open' | 'locked' | 'closed';
}

/**
 * A user or a group.
 *
 * @public
 */
export interface HalPrincipal extends HalResource {
  _type: 'User' | 'Group' | 'PlaceholderUser';
  id: number;
  name: string;
  /** Only when the token may see it. */
  email?: string | null;
}

/**
 * A relation between two work packages, read as "`from` `type` `to`".
 *
 * @public
 */
export interface HalRelation extends HalResource {
  id: number;
  type: string;
  /** The type as seen from `to`. */
  reverseType: string;
}

/**
 * An entry in the history of a work package.
 *
 * @public
 */
export interface HalActivity extends HalResource {
  id: number;
  comment?: HalFormattable;
  details: HalFormattable[];
  /** Only for members with a permission of their own. */
  internal?: boolean;
  createdAt: string;
}

/**
 * A saved query. Its `results` link has the filters and the order as query
 * parameters.
 *
 * @public
 */
export interface HalQuery extends HalResource {
  id: number;
  name: string;
}

/**
 * The first link of a relation, or `undefined` when the resource does not
 * have it or it is empty.
 *
 * @public
 */
export function halLink(
  resource: HalResource,
  rel: string,
): { href: string; title?: string } | undefined {
  const value = resource._links[rel];
  const link = Array.isArray(value) ? value[0] : value;
  if (!link?.href) return undefined;
  return link.title === undefined
    ? { href: link.href }
    : { href: link.href, title: link.title };
}

/**
 * The numeric id at the end of an API path such as `/api/v3/users/5`.
 * `undefined` for an undisclosed resource and for a link without an id.
 *
 * @public
 */
export function halLinkId(link: HalLink | undefined): number | undefined {
  const match = /^\/.*\/(\d+)$/.exec(link?.href?.replace(/[?#].*$/, '') ?? '');
  return match ? Number(match[1]) : undefined;
}

/**
 * A resource that OpenProject embedded in another one.
 *
 * @public
 */
export function halEmbedded<T extends HalResource>(
  resource: HalResource,
  rel: string,
): T | undefined {
  const value = resource._embedded?.[rel];
  return value && typeof value === 'object' && '_links' in value
    ? (value as T)
    : undefined;
}
