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

import type { ReactNode } from 'react';
import { Flex, Link, Text } from '@backstage/ui';
import type { WorkPackageSummary } from '@kwkevinchan/backstage-plugin-openproject-common';
import type { ListState } from './listState';
import { StatusLabel } from './StatusLabel';

/** A number, which leads to the work packages behind it when it has a link. */
function Count(props: { label: ReactNode; count: number; href?: string }) {
  const content = (
    <Flex align="center" gap="2" style={{ display: 'inline-flex' }}>
      {props.label}
      <Text variant="body-small" weight="bold">
        {props.count}
      </Text>
    </Flex>
  );
  return props.href === undefined ? (
    content
  ) : (
    <Link href={props.href} standalone>
      {content}
    </Link>
  );
}

/**
 * The number of work packages of each open status, of all closed ones
 * together and of the overdue ones.
 */
export function Counts(props: {
  summary: WorkPackageSummary;
  emptyText: string;
  /** The address of the list with a filter. */
  hrefOf?: (filter: Partial<ListState>) => string;
}) {
  const { summary, emptyText, hrefOf } = props;
  if (summary.total === 0) return <Text>{emptyText}</Text>;

  const open = summary.statuses.filter(({ isClosed }) => !isClosed);
  const closed = summary.statuses
    .filter(({ isClosed }) => isClosed)
    .reduce((sum, { count }) => sum + count, 0);
  return (
    <Flex gap="4" style={{ flexWrap: 'wrap' }}>
      {open.map(({ id, name, color, count }) => (
        <Count
          key={id}
          label={<StatusLabel name={name} color={color} />}
          count={count}
          href={hrefOf?.({ status: [String(id)] })}
        />
      ))}
      <Count
        label={<Text variant="body-small">All closed</Text>}
        count={closed}
        href={hrefOf?.({ status: ['closed'] })}
      />
      {Boolean(summary.overdue) && (
        <Count
          label={
            <Text variant="body-small" weight="bold" color="danger">
              Overdue
            </Text>
          }
          count={summary.overdue!}
          href={hrefOf?.({ overdue: true })}
        />
      )}
    </Flex>
  );
}
