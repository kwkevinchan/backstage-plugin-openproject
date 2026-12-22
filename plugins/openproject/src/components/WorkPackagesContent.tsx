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
import { useApi } from '@backstage/core-plugin-api';
import { Alert, Flex, Link, Text } from '@backstage/ui';
import { openProjectApiRef } from '../api';
import { FilterBar } from './FilterBar';
import { toBackendQuery, useListState, useOpenWorkPackage } from './listState';
import styles from './drawer.module.css';
import { useEntityOpenProject } from './useEntityOpenProject';
import { WorkPackageDrawer } from './WorkPackageDrawer';
import { WorkPackagesTable } from './WorkPackagesTable';

/** The work packages of the entity, with filters. */
export function WorkPackagesContent() {
  const { entity, link } = useEntityOpenProject();
  const api = useApi(openProjectApiRef);
  const [state, update] = useListState();
  const opened = useOpenWorkPackage();
  const { includeSubprojects } = state;
  const query = toBackendQuery(state).toString();

  const options = useAsync(
    () => api.getFilterOptions(entity, { includeSubprojects }),
    [api, entity, includeSubprojects],
  );
  const list = useAsync(
    () => api.listWorkPackages(entity, new URLSearchParams(query)),
    [api, entity, query],
  );
  const error = list.error ?? options.error;

  return (
    <Flex direction="column" gap="4" data-testid="openproject-content">
      <Flex align="center" justify="between" gap="3">
        <Text as="h2" variant="title-small">
          Work packages
        </Text>
        {list.value && (
          <Link href={list.value.projectUrl} target="_blank">
            Open in OpenProject
          </Link>
        )}
      </Flex>
      {link?.queryId !== undefined && (
        <Alert
          status="info"
          icon
          title={`Showing the OpenProject query #${link.queryId}. The filters narrow its result.`}
        />
      )}
      <div className={styles.withDrawer}>
        <div className={styles.list}>
          <FilterBar
            options={options.value}
            state={state}
            onChange={update}
            hasQuery={link?.queryId !== undefined}
          />
          {error ? (
            <Alert
              status="danger"
              icon
              title="The work packages could not be read"
              description={error.message}
            />
          ) : (
            <WorkPackagesTable
              page={list.value}
              isPending={list.loading}
              showProject={
                includeSubprojects || (link?.projects.length ?? 0) > 1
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
            onClose={opened.close}
          />
        )}
      </div>
    </Flex>
  );
}
