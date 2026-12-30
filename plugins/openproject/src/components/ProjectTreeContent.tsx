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

import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import useAsync from 'react-use/esm/useAsync';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import { Alert, Skeleton, Text } from '@backstage/ui';
import type { ProjectTreeNode } from '@kwkevinchan/backstage-plugin-openproject-common';
import { openProjectTranslationRef } from '../translation';
import { describeError } from './describeError';
import { ProjectTree } from './ProjectTree';
import { useLastValue } from './useLastValue';
import { WorkPackagesPanel } from './WorkPackagesPanel';
import styles from './tree.module.css';
import { useOpenProjectApi } from './useUserAuth';
import { UserAuthGate } from './UserAuthGate';

function findNode(
  node: ProjectTreeNode,
  id: string | null,
): ProjectTreeNode | undefined {
  if (node.id === id) return node;
  for (const child of node.children) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return undefined;
}

function ProjectTreeTab() {
  const { entity } = useEntity();
  const api = useOpenProjectApi();
  const { t } = useTranslationRef(openProjectTranslationRef);
  const [search, setSearch] = useSearchParams();
  // Goes up when something was changed here, to read the numbers again.
  const [revision, setRevision] = useState(0);
  const { value, error } = useAsync(
    () => api.getProjectTree(entity),
    [api, entity, revision],
  );
  const tree = useLastValue(value);
  const selected = tree && (findNode(tree, search.get('node')) ?? tree);

  const select = (id: string) =>
    setSearch(current => {
      const next = new URLSearchParams(current);
      next.set('node', id);
      // They belong to the list of the other node.
      next.delete('page');
      next.delete('wp');
      return next;
    });

  const problem = error && (
    <Alert
      status="danger"
      icon
      title={t('projectTree.readError')}
      description={describeError(t, error)}
    />
  );
  if (!tree || !selected) {
    return problem ?? <Skeleton width="100%" height={240} />;
  }
  if (tree.children.length === 0 && !tree.project) {
    return <Text>{t('projectTree.empty')}</Text>;
  }
  return (
    <div className={styles.layout} data-testid="openproject-tree">
      <nav className={styles.tree} aria-label="Projects">
        {problem}
        <ProjectTree tree={tree} selected={selected.id} onSelect={select} />
      </nav>
      <div className={styles.list}>
        {selected.numbersOnly ? (
          <Alert
            status="info"
            icon
            title={t('projectTree.tooManyTitle')}
            description={t('projectTree.tooManyDescription')}
          />
        ) : (
          <WorkPackagesPanel
            entity={entity}
            node={selected}
            onChange={() => setRevision(number => number + 1)}
          />
        )}
      </div>
    </div>
  );
}

/**
 * The tab with the projects of the entity and of everything it leads to.
 * The chosen node is in the address, like the filters of its list.
 */
export function ProjectTreeContent() {
  return (
    <UserAuthGate keepsInput>
      <ProjectTreeTab />
    </UserAuthGate>
  );
}
