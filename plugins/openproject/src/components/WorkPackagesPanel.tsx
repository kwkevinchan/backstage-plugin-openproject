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

import { useMemo, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import type { Entity } from '@backstage/catalog-model';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { Alert, Flex, Link, Text } from '@backstage/ui';
import type {
  CreateWorkPackageResult,
  ProjectTreeNode,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import type { ProjectScope } from '../api';
import { openProjectTranslationRef } from '../translation';
import { CreateWorkPackage } from './CreateWorkPackage';
import { describeError } from './describeError';
import { FilterBar } from './FilterBar';
import { toBackendQuery, useListState, useOpenWorkPackage } from './listState';
import styles from './drawer.module.css';
import { useEntityOpenProject } from './useEntityOpenProject';
import { useWriteEnabled } from './useWriteEnabled';
import { WorkPackageDrawer } from './WorkPackageDrawer';
import { WorkPackagesTable } from './WorkPackagesTable';
import { ConnectedAccount } from './UserAuthGate';
import { useIsUserIdentity, useOpenProjectApi } from './useUserAuth';

/**
 * A list of work packages with filters, a drawer for one of them and a
 * dialog to create one.
 */
export function WorkPackagesPanel(props: {
  entity: Entity;
  /** The part of the project tree to show, instead of the entity alone. */
  node?: ProjectTreeNode;
  /** Something was changed here. */
  onChange?: () => void;
}) {
  const { entity, node, onChange } = props;
  const { link } = useEntityOpenProject();
  const api = useOpenProjectApi();
  const { t } = useTranslationRef(openProjectTranslationRef);
  const [state, update] = useListState();
  const opened = useOpenWorkPackage();
  const canWrite = useWriteEnabled();
  const isUserIdentity = useIsUserIdentity();
  // Goes up when something was changed here, to read the list again.
  const [revision, setRevision] = useState(0);
  const [created, setCreated] = useState<CreateWorkPackageResult>();
  const reload = () => {
    setRevision(value => value + 1);
    onChange?.();
  };
  const { includeSubprojects } = state;
  // Another object with the same id comes with every new number in the tree.
  const nodeId = node?.id;
  const scope = useMemo<ProjectScope>(
    () =>
      nodeId === undefined
        ? { includeSubprojects }
        : { tree: true, node: nodeId },
    [nodeId, includeSubprojects],
  );
  const query = toBackendQuery(state, scope).toString();
  const queryId = node ? undefined : link?.queryId;

  const options = useAsync(
    () => api.getFilterOptions(entity, scope),
    [api, entity, scope],
  );
  const list = useAsync(
    () => api.listWorkPackages(entity, new URLSearchParams(query)),
    [api, entity, query, revision],
  );
  const error = list.error ?? options.error;

  return (
    <Flex direction="column" gap="4" data-testid="openproject-content">
      <Flex align="center" justify="between" gap="3">
        <Text as="h2" variant="title-small">
          Work packages
        </Text>
        <Flex align="center" gap="3">
          {isUserIdentity && !node && <ConnectedAccount />}
          {list.value && (
            <Link href={list.value.projectUrl} target="_blank">
              Open in OpenProject
            </Link>
          )}
          {canWrite && (
            <CreateWorkPackage
              entity={entity}
              ownProjects={
                node?.project ? [node.project.identifier] : link?.projects ?? []
              }
              node={node}
              onCreated={result => {
                setCreated(result);
                reload();
              }}
              onUnconfirmed={reload}
            />
          )}
        </Flex>
      </Flex>
      {created && (
        <Alert
          status="success"
          icon
          title={
            <Link href={opened.hrefOf(created.id)}>
              {t('workPackagesPanel.created', { id: String(created.id) })}
            </Link>
          }
          description={
            created.responsibleSet === false
              ? t('workPackagesPanel.nobodyAccountable')
              : undefined
          }
        />
      )}
      {queryId !== undefined && (
        <Alert
          status="info"
          icon
          title={t('workPackagesPanel.query', { id: String(queryId) })}
        />
      )}
      <div className={styles.withDrawer}>
        <div className={styles.list}>
          <FilterBar
            options={options.value}
            state={state}
            onChange={update}
            hasQuery={queryId !== undefined}
            hasSubprojects={!node}
          />
          {error ? (
            <Alert
              status="danger"
              icon
              title={t('workPackagesPanel.readError')}
              description={describeError(t, error)}
            />
          ) : (
            <WorkPackagesTable
              page={list.value}
              isPending={list.loading}
              showProject={
                node !== undefined ||
                includeSubprojects ||
                (link?.projects.length ?? 0) > 1
              }
              onPageChange={page => update({ page })}
              onPageSizeChange={pageSize => update({ pageSize })}
            />
          )}
        </div>
        {opened.id !== undefined && (
          <WorkPackageDrawer
            // Another work package starts empty, never with the last one.
            key={opened.id}
            entity={entity}
            id={opened.id}
            isTree={node !== undefined}
            onClose={opened.close}
            onChange={reload}
          />
        )}
      </div>
    </Flex>
  );
}
