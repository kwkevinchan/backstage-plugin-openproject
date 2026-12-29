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

import useAsync from 'react-use/esm/useAsync';
import { useApi, useRouteRef } from '@backstage/core-plugin-api';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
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
import { openProjectApiRef } from '../api';
import { entityContentRouteRef } from '../routes';
import { openProjectTranslationRef } from '../translation';
import { Counts } from './Counts';
import { describeError } from './describeError';
import { writeListState } from './listState';
import { useEntityOpenProject } from './useEntityOpenProject';

/** The number of work packages of the entity by status. */
export function OverviewCard() {
  const { entity, link } = useEntityOpenProject();
  const api = useApi(openProjectApiRef);
  const { t } = useTranslationRef(openProjectTranslationRef);
  const contentRoute = useRouteRef(entityContentRouteRef);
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
            title={t('overviewCard.readError')}
            description={describeError(t, error)}
          />
        )}
        {value && (
          <Counts
            summary={value}
            emptyText={
              link?.queryId === undefined
                ? t('overviewCard.empty')
                : t('overviewCard.emptyQuery', { id: String(link.queryId) })
            }
            hrefOf={filter => `${contentRoute()}?${writeListState(filter)}`}
          />
        )}
      </CardBody>
    </Card>
  );
}
