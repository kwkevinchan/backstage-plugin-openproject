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

import { Fragment, isValidElement, type ReactNode, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import type { Entity } from '@backstage/catalog-model';
import { useApi } from '@backstage/core-plugin-api';
import type { ResponseError } from '@backstage/errors';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { Alert, ButtonIcon, Flex, Link, Skeleton, Text } from '@backstage/ui';
import type {
  LinkedWorkPackageDto,
  WorkPackageDetail,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { RiCloseLine } from '@remixicon/react';
import { openProjectApiRef } from '../api';
import { openProjectTranslationRef } from '../translation';
import { ActivityList } from './ActivityList';
import { CommentForm } from './CommentForm';
import { describeError } from './describeError';
import styles from './drawer.module.css';
import { formatDuration } from './format';
import { HtmlContent } from './HtmlContent';
import { StatusLabel } from './StatusLabel';
import { StatusSelect } from './StatusSelect';
import { useLastValue } from './useLastValue';
import { useWriteEnabled } from './useWriteEnabled';

/** How OpenProject calls the types of relations on its pages. */
const RELATION_LABELS: Record<string, string> = {
  relates: 'Related to',
  duplicates: 'Duplicates',
  duplicated: 'Duplicated by',
  blocks: 'Blocks',
  blocked: 'Blocked by',
  precedes: 'Precedes',
  follows: 'Follows',
  includes: 'Includes',
  partof: 'Part of',
  requires: 'Requires',
  required: 'Required by',
};

function Section(props: { title: string; children: ReactNode }) {
  return (
    <section aria-label={props.title}>
      <Text as="h4" variant="title-x-small" style={{ margin: '0 0 8px' }}>
        {props.title}
      </Text>
      {props.children}
    </section>
  );
}

function Fields(props: { item: WorkPackageDetail; status: ReactNode }) {
  const { item, status } = props;
  const fields: [string, ReactNode][] = [
    ['Type', item.type],
    ['Status', status],
    ['Assignee', item.assignee?.name],
    ['Accountable', item.accountable?.name],
    ['Version', item.version],
    ['Start date', item.startDate],
    ['Due date', item.dueDate],
    [
      '% done',
      item.percentageDone === undefined ? undefined : `${item.percentageDone}%`,
    ],
    ['Time spent', formatDuration(item.spentTime)],
  ];
  return (
    <dl className={styles.fields}>
      {fields.map(([label, value]) => (
        <Fragment key={label}>
          <dt>
            <Text variant="body-small" color="secondary">
              {label}
            </Text>
          </dt>
          <dd>
            {isValidElement(value) ? (
              value
            ) : (
              <Text variant="body-small">{value || '–'}</Text>
            )}
          </dd>
        </Fragment>
      ))}
    </dl>
  );
}

/** Leads to OpenProject, because the others can be in any project. */
function LinkedItems(props: {
  items: LinkedWorkPackageDto[];
  /** The address of a work package without its id. */
  baseUrl: string;
}) {
  return (
    <ul className={styles.items}>
      {props.items.map(({ id, subject, status }) => (
        <li key={id}>
          <Link
            href={`${props.baseUrl}${id}`}
            target="_blank"
            variant="body-small"
          >
            {subject ? `#${id} ${subject}` : `#${id}`}
          </Link>
          {status && (
            <Text variant="body-small" color="secondary">
              {` ${status}`}
            </Text>
          )}
        </li>
      ))}
    </ul>
  );
}

function Relations(props: { item: WorkPackageDetail; baseUrl: string }) {
  const { item, baseUrl } = props;
  const groups = new Map<string, LinkedWorkPackageDto[]>();
  for (const { type, other } of item.relations) {
    groups.set(type, [...(groups.get(type) ?? []), other]);
  }
  return (
    <>
      {[...groups].map(([type, items]) => (
        <Section key={type} title={RELATION_LABELS[type] ?? type}>
          <LinkedItems items={items} baseUrl={baseUrl} />
        </Section>
      ))}
    </>
  );
}

function Detail(props: { item: WorkPackageDetail; status: ReactNode }) {
  const { item, status } = props;
  const { t } = useTranslationRef(openProjectTranslationRef);
  const baseUrl = item.url.slice(0, -String(item.id).length);
  return (
    <>
      <Text as="h3" variant="title-small" style={{ margin: 0 }}>
        {item.subject}
      </Text>
      <Link href={item.url} target="_blank" variant="body-small">
        Open in OpenProject
      </Link>
      <Fields item={item} status={status} />
      <Section title="Description">
        {item.descriptionHtml ? (
          <HtmlContent html={item.descriptionHtml} />
        ) : (
          <Text variant="body-small" color="secondary">
            {t('workPackageDrawer.noDescription')}
          </Text>
        )}
      </Section>
      {item.parent && (
        <Section title="Parent">
          <LinkedItems items={[item.parent]} baseUrl={baseUrl} />
        </Section>
      )}
      {item.children.length > 0 && (
        <Section title="Children">
          <LinkedItems items={item.children} baseUrl={baseUrl} />
        </Section>
      )}
      <Relations item={item} baseUrl={baseUrl} />
    </>
  );
}

const isNotFound = (error: Error): boolean =>
  (error as ResponseError).response?.status === 404;

/** One work package next to the list. */
export function WorkPackageDrawer(props: {
  entity: Entity;
  id: number;
  /** It comes from the project tree of the entity. */
  isTree: boolean;
  onClose: () => void;
  /** The work package was changed here. */
  onChange: () => void;
}) {
  const { entity, id, isTree, onClose, onChange } = props;
  const [revision, setRevision] = useState(0);
  const reload = () => {
    setRevision(value => value + 1);
    onChange();
  };
  const api = useApi(openProjectApiRef);
  const { t } = useTranslationRef(openProjectTranslationRef);
  const canWrite = useWriteEnabled();
  const detail = useAsync(
    () => api.getWorkPackage(entity, id, { tree: isTree }),
    [api, entity, id, isTree, revision],
  );
  const { error } = detail;
  const value = useLastValue(detail.value);

  return (
    <aside
      className={styles.drawer}
      aria-label={`Work package #${id}`}
      data-testid="openproject-drawer"
    >
      <Flex direction="column" gap="4">
        <Flex align="center" justify="between" gap="2">
          <Text variant="body-small" color="secondary">
            #{id}
          </Text>
          <ButtonIcon
            aria-label="Close the work package"
            variant="tertiary"
            icon={<RiCloseLine />}
            onPress={onClose}
          />
        </Flex>
        {detail.loading && !value && <Skeleton width="100%" height={240} />}
        {error &&
          (isNotFound(error) ? (
            <Alert
              status="info"
              icon
              title={t('workPackageDrawer.notFoundTitle')}
              description={t('workPackageDrawer.notFoundDescription', {
                id: String(id),
              })}
            />
          ) : (
            <Alert
              status="danger"
              icon
              title={t('workPackageDrawer.readError')}
              description={describeError(t, error)}
            />
          ))}
        {value && (
          <>
            <Detail
              item={value}
              status={
                value.allowedStatuses?.length ? (
                  <StatusSelect
                    entity={entity}
                    item={value}
                    onChange={reload}
                  />
                ) : (
                  <StatusLabel {...value.status} />
                )
              }
            />
            <Section title="Activity">
              <Flex direction="column" gap="4">
                {canWrite && (
                  <CommentForm entity={entity} id={id} onChange={reload} />
                )}
                <ActivityList
                  entity={entity}
                  item={value}
                  isTree={isTree}
                  revision={revision}
                />
              </Flex>
            </Section>
          </>
        )}
      </Flex>
    </aside>
  );
}
