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
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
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
import type { VersionProgress } from '@kwkevinchan/backstage-plugin-openproject-common';
import { openProjectTranslationRef } from '../translation';
import { describeError } from './describeError';
import styles from './versions.module.css';
import { useOpenProjectApi } from './useUserAuth';
import { UserAuthGate } from './UserAuthGate';

function Version({ version }: { version: VersionProgress }) {
  const { t } = useTranslationRef(openProjectTranslationRef);
  const { name, sharedBy, open, closed, url } = version;
  const total = open + closed;
  return (
    <li>
      <Flex justify="between" gap="3">
        <span>
          <Link href={url} target="_blank">
            {name}
          </Link>
          {sharedBy && (
            <Text variant="body-small" color="secondary">
              {' '}
              shared by {sharedBy}
            </Text>
          )}
        </span>
        <Text variant="body-small" color="secondary">
          {total === 0
            ? t('versionsCard.emptyVersion')
            : `${closed} of ${total} closed`}
        </Text>
      </Flex>
      <div
        role="progressbar"
        aria-label={name}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={closed}
        className={styles.bar}
      >
        <div style={{ width: `${total && (closed / total) * 100}%` }} />
      </div>
    </li>
  );
}

function Versions() {
  const { entity } = useEntity();
  const api = useOpenProjectApi();
  const { t } = useTranslationRef(openProjectTranslationRef);
  const { value, loading, error } = useAsync(
    () => api.getVersions(entity),
    [api, entity],
  );
  return (
    <Card data-testid="openproject-versions">
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          Versions
        </Text>
      </CardHeader>
      <CardBody>
        {loading && <Skeleton width="60%" height={20} />}
        {error && (
          <Alert
            status="danger"
            icon
            title={t('versionsCard.readError')}
            description={describeError(t, error)}
          />
        )}
        {value?.length === 0 && <Text>{t('versionsCard.empty')}</Text>}
        <ul className={styles.versions}>
          {value?.map(version => (
            <Version key={version.id} version={version} />
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}

/** How far the versions of the project are. */
export function VersionsCard() {
  return (
    <UserAuthGate
      frame={prompt => (
        <Card data-testid="openproject-versions">
          <CardHeader>
            <Text as="h3" variant="title-x-small">
              Versions
            </Text>
          </CardHeader>
          <CardBody>{prompt}</CardBody>
        </Card>
      )}
    >
      <Versions />
    </UserAuthGate>
  );
}
