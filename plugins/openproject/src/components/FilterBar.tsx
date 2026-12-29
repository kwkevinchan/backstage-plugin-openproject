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

import { useEffect, useRef, useState } from 'react';
import useDebounce from 'react-use/esm/useDebounce';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { Flex, SearchField, Select, Switch } from '@backstage/ui';
import type { FilterOptions } from '@kwkevinchan/backstage-plugin-openproject-common';
import { openProjectTranslationRef } from '../translation';
import type { ListState } from './listState';

const STATUS_GROUPS = [
  { id: 'open', label: 'Open' },
  { id: 'closed', label: 'Closed' },
  { id: 'all', label: 'All' },
];
const isGroup = (key: string) => STATUS_GROUPS.some(({ id }) => id === key);

/** A group of statuses and single statuses replace each other. */
export function nextStatuses(before: string[], after: string[]): string[] {
  const added = after.find(key => !before.includes(key));
  if (added === undefined) return after;
  return isGroup(added) ? [added] : after.filter(key => !isGroup(key));
}

function MultiSelect(props: {
  label: string;
  placeholder: string;
  options: { id: string; label: string }[];
  /** The options have been read, so a value missing from them is stale. */
  loaded: boolean;
  value: string[];
  onChange: (value: string[]) => void;
}) {
  const { t } = useTranslationRef(openProjectTranslationRef);
  // A filter can stay in the address after the projects in scope change, for
  // example when another node of the tree is chosen. Its id is then not among
  // the options, so it is listed too and can be seen and taken off.
  const known = new Set(props.options.map(option => option.id));
  const stale = props.loaded
    ? props.value
        .filter(id => !known.has(id))
        .map(id => ({ id, label: t('filterBar.staleOption', { id }) }))
    : [];
  return (
    <Select
      label={props.label}
      placeholder={props.placeholder}
      selectionMode="multiple"
      options={[...props.options, ...stale]}
      value={props.value}
      onChange={keys => props.onChange((keys ?? []).map(String))}
      style={{ minWidth: 180 }}
    />
  );
}

const byId = <T extends { id: number }>(
  items: T[] | undefined,
  label: (item: T) => string,
) => (items ?? []).map(item => ({ id: String(item.id), label: label(item) }));

/** The filters above the table. */
export function FilterBar(props: {
  options?: FilterOptions;
  state: ListState;
  onChange: (change: Partial<ListState>) => void;
  /** The entity shows a saved query, which can have its own status filter. */
  hasQuery: boolean;
  /** The list can include the subprojects. */
  hasSubprojects: boolean;
}) {
  const { options, state, onChange, hasQuery, hasSubprojects } = props;

  // Typing changes the address, and with it the request, only after a pause.
  const [text, setText] = useState(state.q);
  const written = useRef(state.q);
  useEffect(() => {
    // The field follows the address only when someone else changed it. What
    // was written from here lacks the space the user may have typed last.
    if (state.q === written.current) return;
    written.current = state.q;
    setText(state.q);
  }, [state.q]);
  useDebounce(
    () => {
      const q = text.trim();
      if (q === state.q) return;
      written.current = q;
      onChange({ q });
    },
    300,
    [text],
  );

  const status = state.status.length || hasQuery ? state.status : ['open'];
  return (
    <Flex align="end" gap="3" style={{ flexWrap: 'wrap' }}>
      <MultiSelect
        label="Status"
        loaded={options !== undefined}
        placeholder="As in the query"
        options={[...STATUS_GROUPS, ...byId(options?.statuses, s => s.name)]}
        value={status}
        onChange={value => onChange({ status: nextStatuses(status, value) })}
      />
      <MultiSelect
        label="Type"
        loaded={options !== undefined}
        placeholder="All types"
        options={byId(options?.types, type => type.name)}
        value={state.type}
        onChange={type => onChange({ type })}
      />
      <MultiSelect
        label="Assignee"
        loaded={options !== undefined}
        placeholder="Everyone"
        options={byId(options?.assignees, assignee => assignee.name)}
        value={state.assignee}
        onChange={assignee => onChange({ assignee })}
      />
      <MultiSelect
        label="Version"
        loaded={options !== undefined}
        placeholder="All versions"
        options={byId(options?.versions, version =>
          version.sharedBy
            ? `${version.name} (${version.sharedBy})`
            : version.name,
        )}
        value={state.version}
        onChange={version => onChange({ version })}
      />
      <SearchField
        label="Subject or id"
        size="small"
        value={text}
        onChange={setText}
        style={{ width: 240 }}
      />
      <Switch
        label="Overdue only"
        isSelected={state.overdue}
        onChange={overdue => onChange({ overdue })}
      />
      {hasSubprojects && (
        <Switch
          label="Include subprojects"
          isSelected={state.includeSubprojects}
          onChange={includeSubprojects => onChange({ includeSubprojects })}
        />
      )}
    </Flex>
  );
}
