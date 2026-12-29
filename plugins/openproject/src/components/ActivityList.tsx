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
import type { Entity } from '@backstage/catalog-model';
import { useApi } from '@backstage/core-plugin-api';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { Alert, Flex, Link, Skeleton, Text } from '@backstage/ui';
import type { WorkPackageDto } from '@kwkevinchan/backstage-plugin-openproject-common';
import { openProjectApiRef } from '../api';
import { openProjectTranslationRef } from '../translation';
import { describeError } from './describeError';
import styles from './drawer.module.css';
import { formatTime } from './format';
import { HtmlContent } from './HtmlContent';

/** The latest comments and changes of a work package, newest first. */
export function ActivityList(props: {
  entity: Entity;
  item: WorkPackageDto;
  isTree: boolean;
  /** Another number reads the list again. */
  revision: number;
}) {
  const { entity, item, isTree, revision } = props;
  const api = useApi(openProjectApiRef);
  const { t } = useTranslationRef(openProjectTranslationRef);
  const { value, loading, error } = useAsync(
    () => api.getActivities(entity, item.id, { tree: isTree }),
    [api, entity, item.id, isTree, revision],
  );

  if (loading && !value) return <Skeleton width="100%" height={80} />;
  if (!value) {
    return (
      <Alert
        status="danger"
        icon
        title={t('activityList.readError')}
        description={error && describeError(t, error)}
      />
    );
  }
  return (
    <Flex direction="column" gap="3">
      <ul className={styles.items}>
        {value.items.map(activity => (
          <li key={activity.id}>
            <Text variant="body-small" weight="bold">
              {activity.user}
            </Text>
            <Text variant="body-small" color="secondary">
              {` ${formatTime(activity.createdAt)}`}
            </Text>
            {activity.commentHtml && (
              <HtmlContent html={activity.commentHtml} />
            )}
            {activity.changes.map((change, index) => (
              <Text key={index} as="p" variant="body-small">
                {change}
              </Text>
            ))}
          </li>
        ))}
      </ul>
      {value.total > value.items.length && (
        <Link
          href={`${item.url}/activity`}
          target="_blank"
          variant="body-small"
        >
          See all in OpenProject
        </Link>
      )}
    </Flex>
  );
}
