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
import {
  type Entity,
  RELATION_HAS_PART,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { useApi, useRouteRef } from '@backstage/core-plugin-api';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  entityRouteParams,
  entityRouteRef,
  useEntity,
} from '@backstage/plugin-catalog-react';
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
import {
  isOpenProjectResource,
  OPENPROJECT_RESOURCE_TYPE,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { catalogIndexRouteRef } from '../routes';
import { openProjectTranslationRef } from '../translation';
import { Counts } from './Counts';
import { describeError } from './describeError';
import styles from './drawer.module.css';
import { useOpenProjectApi } from './useUserAuth';
import { UserAuthGate } from './UserAuthGate';

const MAX_ROWS = 20;

const titleOf = ({ metadata }: Entity) => metadata.title ?? metadata.name;

const CATALOG_FILTER = new URLSearchParams({
  'filters[kind]': 'resource',
  'filters[type]': OPENPROJECT_RESOURCE_TYPE,
  'filters[user]': 'all',
});

function SubprojectRow({ entity }: { entity: Entity }) {
  const api = useOpenProjectApi();
  const { t } = useTranslationRef(openProjectTranslationRef);
  const entityRoute = useRouteRef(entityRouteRef);
  const { value, loading, error } = useAsync(
    () => api.getSummary(entity),
    [api, entity],
  );
  return (
    <li>
      <Flex gap="4" align="start" style={{ flexWrap: 'wrap' }}>
        <div style={{ width: 240 }}>
          <Link href={entityRoute(entityRouteParams(entity))}>
            {titleOf(entity)}
          </Link>
        </div>
        {loading && <Skeleton width={240} height={20} />}
        {error && (
          <Text variant="body-small" color="danger">
            {describeError(t, error)}
          </Text>
        )}
        {value && (
          <Counts summary={value} emptyText={t('subprojectsCard.empty')} />
        )}
      </Flex>
    </li>
  );
}

function Subprojects() {
  const { entity } = useEntity();
  const catalogApi = useApi(catalogApiRef);
  const { t } = useTranslationRef(openProjectTranslationRef);
  const catalogIndex = useRouteRef(catalogIndexRouteRef);
  const { value, loading, error } = useAsync(async () => {
    const entityRefs = (entity.relations ?? [])
      .filter(({ type }) => type === RELATION_HAS_PART)
      .map(({ targetRef }) => targetRef);
    const { items } = await catalogApi.getEntitiesByRefs({ entityRefs });
    return items
      .filter(
        (item): item is Entity =>
          item !== undefined && isOpenProjectResource(item),
      )
      .sort((a, b) => titleOf(a).localeCompare(titleOf(b)));
  }, [catalogApi, entity]);
  const hidden = (value?.length ?? 0) - MAX_ROWS;

  // The user cannot read any of them.
  if (value?.length === 0) return null;
  return (
    <Card data-testid="openproject-subprojects">
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          Subprojects
        </Text>
      </CardHeader>
      <CardBody>
        {loading && <Skeleton width="60%" height={20} />}
        {error && (
          <Alert
            status="danger"
            icon
            title={t('subprojectsCard.readError')}
            description={describeError(t, error)}
          />
        )}
        <Flex direction="column" gap="3">
          <ul className={styles.items}>
            {value?.slice(0, MAX_ROWS).map(item => (
              <SubprojectRow key={stringifyEntityRef(item)} entity={item} />
            ))}
          </ul>
          {hidden > 0 && (
            <Link
              href={catalogIndex && `${catalogIndex()}?${CATALOG_FILTER}`}
              variant="body-small"
            >
              {hidden} more in the catalog
            </Link>
          )}
        </Flex>
      </CardBody>
    </Card>
  );
}

/** The projects directly below a project, with their numbers. */
export function SubprojectsCard() {
  return (
    <UserAuthGate
      frame={prompt => (
        <Card data-testid="openproject-subprojects">
          <CardHeader>
            <Text as="h3" variant="title-x-small">
              Subprojects
            </Text>
          </CardHeader>
          <CardBody>{prompt}</CardBody>
        </Card>
      )}
    >
      <Subprojects />
    </UserAuthGate>
  );
}
