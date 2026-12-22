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
import useAsync from 'react-use/esm/useAsync';
import { useApi, useRouteRef } from '@backstage/core-plugin-api';
import {
  Alert,
  Card,
  CardBody,
  CardHeader,
  Flex,
  Link,
  Skeleton,
  Text,
} from '@backstage/ui';
import type { WorkPackageSummary } from '@kwkevinchan/backstage-plugin-openproject-common';
import { openProjectApiRef } from '../api';
import { entityContentRouteRef } from '../routes';
import { type ListState, writeListState } from './listState';
import { StatusLabel } from './StatusLabel';
import { useEntityOpenProject } from './useEntityOpenProject';

/** A number that leads to the work packages behind it. */
function CountLink(props: {
  label: ReactNode;
  count: number;
  filter: Partial<ListState>;
}) {
  const contentRoute = useRouteRef(entityContentRouteRef);
  return (
    <Link href={`${contentRoute()}?${writeListState(props.filter)}`} standalone>
      <Flex align="center" gap="2" style={{ display: 'inline-flex' }}>
        {props.label}
        <Text variant="body-small" weight="bold">
          {props.count}
        </Text>
      </Flex>
    </Link>
  );
}

function Counts(props: { summary: WorkPackageSummary; queryId?: number }) {
  const { summary, queryId } = props;
  if (summary.total === 0) {
    return (
      <Text>
        {queryId === undefined
          ? 'This project has no work packages yet.'
          : `The OpenProject query #${queryId} finds no work packages.`}
      </Text>
    );
  }
  const open = summary.statuses.filter(({ isClosed }) => !isClosed);
  const closed = summary.statuses
    .filter(({ isClosed }) => isClosed)
    .reduce((sum, { count }) => sum + count, 0);
  return (
    <Flex gap="4" style={{ flexWrap: 'wrap' }}>
      {open.map(({ id, name, color, count }) => (
        <CountLink
          key={id}
          label={<StatusLabel name={name} color={color} />}
          count={count}
          filter={{ status: [String(id)] }}
        />
      ))}
      <CountLink
        label={<Text variant="body-small">All closed</Text>}
        count={closed}
        filter={{ status: ['closed'] }}
      />
      {Boolean(summary.overdue) && (
        <CountLink
          label={
            <Text variant="body-small" weight="bold" color="danger">
              Overdue
            </Text>
          }
          count={summary.overdue!}
          filter={{ overdue: true }}
        />
      )}
    </Flex>
  );
}

/** The number of work packages of the entity by status. */
export function OverviewCard() {
  const { entity, link } = useEntityOpenProject();
  const api = useApi(openProjectApiRef);
  const { value, loading, error } = useAsync(
    () => api.getSummary(entity),
    [api, entity],
  );

  return (
    <Card data-testid="openproject-overview">
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          {value?.projects.map(({ name }) => name).join(', ') ?? 'OpenProject'}
        </Text>
        <Flex gap="3" style={{ flexWrap: 'wrap' }}>
          {value?.projects.map(({ id, name, url }) => (
            <Link key={id} href={url} target="_blank" variant="body-small">
              {value.projects.length > 1
                ? `Open ${name} in OpenProject`
                : 'Open in OpenProject'}
            </Link>
          ))}
        </Flex>
      </CardHeader>
      <CardBody>
        {loading && <Skeleton width="60%" height={20} />}
        {error && (
          <Alert
            status="danger"
            icon
            title="The work packages could not be read"
            description={error.message}
          />
        )}
        {value && <Counts summary={value} queryId={link?.queryId} />}
      </CardBody>
    </Card>
  );
}
