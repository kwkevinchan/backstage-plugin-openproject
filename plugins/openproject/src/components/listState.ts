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

import { useCallback, useMemo } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { type ProjectScope, toQuery } from '../api';

/** The filters that hold a list of ids. */
export type IdFilter = 'type' | 'assignee' | 'version';

export const DEFAULT_PAGE_SIZE = 20;
export const PAGE_SIZES = [10, 20, 50];

/** What the table shows. */
export interface ListState {
  /**
   * `open`, `closed`, `all` or ids. Empty for the default: the filter of the
   * saved query, or open ones.
   */
  status: string[];
  type: string[];
  assignee: string[];
  version: string[];
  q: string;
  overdue: boolean;
  includeSubprojects: boolean;
  page: number;
  pageSize: number;
}

const readPositive = (value: string | null, fallback: number) =>
  value && /^[1-9]\d{0,8}$/.test(value) ? Number(value) : fallback;

const readList = (search: URLSearchParams, name: string) =>
  search.getAll(name).flatMap(value => value.split(',').filter(Boolean));

export const readListState = (search: URLSearchParams): ListState => ({
  status: readList(search, 'status'),
  type: readList(search, 'type'),
  assignee: readList(search, 'assignee'),
  version: readList(search, 'version'),
  q: search.get('q') ?? '',
  overdue: search.get('overdue') === 'true',
  includeSubprojects: search.get('includeSubprojects') === 'true',
  page: readPositive(search.get('page'), 1),
  pageSize: readPositive(search.get('pageSize'), DEFAULT_PAGE_SIZE),
});

/**
 * Writes the state into a query string and keeps the parameters of others.
 * Defaults are left out, so the address stays short.
 */
export function writeListState(
  state: Partial<ListState>,
  keep?: URLSearchParams,
): URLSearchParams {
  const search = new URLSearchParams(keep);
  const set = (name: string, value: string | undefined) =>
    value ? search.set(name, value) : search.delete(name);
  set('status', state.status?.join(','));
  set('type', state.type?.join(','));
  set('assignee', state.assignee?.join(','));
  set('version', state.version?.join(','));
  set('q', state.q);
  set('overdue', state.overdue ? 'true' : undefined);
  set('includeSubprojects', state.includeSubprojects ? 'true' : undefined);
  set('page', state.page && state.page > 1 ? String(state.page) : undefined);
  set(
    'pageSize',
    state.pageSize && state.pageSize !== DEFAULT_PAGE_SIZE
      ? String(state.pageSize)
      : undefined,
  );
  return search;
}

/** The state as parameters of the backend route, for the projects in scope. */
export function toBackendQuery(
  state: ListState,
  scope: ProjectScope,
): URLSearchParams {
  const query = writeListState(
    { ...state, includeSubprojects: false, page: 1 },
    toQuery(scope),
  );
  if (scope.includeSubprojects) query.set('includeSubprojects', 'true');
  query.set('offset', String(state.page));
  query.set('pageSize', String(state.pageSize));
  return query;
}

/**
 * Keeps the state in the address of the page, so that a reload or a shared
 * link shows the same work packages.
 */
export function useListState(): [
  ListState,
  (change: Partial<ListState>) => void,
] {
  const [search, setSearch] = useSearchParams();
  const state = useMemo(() => readListState(search), [search]);
  const update = useCallback(
    (change: Partial<ListState>) =>
      setSearch(
        // Another filter has other pages.
        current =>
          writeListState(
            { ...readListState(current), page: 1, ...change },
            current,
          ),
        { replace: true },
      ),
    [setSearch],
  );
  return [state, update];
}

/** The work package in the drawer, and the way to open and close it. */
export function useOpenWorkPackage(): {
  id?: number;
  /** The address of this page with another work package in the drawer. */
  hrefOf: (id: number) => string;
  close: () => void;
} {
  const { pathname } = useLocation();
  const [search, setSearch] = useSearchParams();
  const id = readPositive(search.get('wp'), 0) || undefined;
  return {
    id,
    hrefOf: other => {
      const next = new URLSearchParams(search);
      next.set('wp', String(other));
      return `${pathname}?${next}`;
    },
    close: () =>
      setSearch(
        current => {
          const next = new URLSearchParams(current);
          next.delete('wp');
          return next;
        },
        { replace: true },
      ),
  };
}
