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
import { ButtonIcon, Text } from '@backstage/ui';
import type { ProjectTreeNode } from '@kwkevinchan/backstage-plugin-openproject-common';
import {
  RiArrowDownSLine,
  RiArrowRightSLine,
  RiFolder3Line,
  RiNodeTree,
} from '@remixicon/react';
import styles from './tree.module.css';

interface TreeProps {
  selected: string;
  onSelect: (id: string) => void;
}

function Node(props: TreeProps & { node: ProjectTreeNode }) {
  const { node, selected, onSelect } = props;
  const [isOpen, setIsOpen] = useState(true);
  const Icon = node.project ? RiFolder3Line : RiNodeTree;
  return (
    <li>
      <div className={styles.node}>
        {node.children.length > 0 ? (
          <ButtonIcon
            variant="tertiary"
            size="small"
            aria-label={`Parts of ${node.title}`}
            aria-expanded={isOpen}
            icon={isOpen ? <RiArrowDownSLine /> : <RiArrowRightSLine />}
            onPress={() => setIsOpen(!isOpen)}
          />
        ) : (
          <span className={styles.leaf} />
        )}
        <button
          type="button"
          className={styles.name}
          aria-current={node.id === selected}
          onClick={() => onSelect(node.id)}
        >
          <Icon size={16} aria-hidden />
          <span className={styles.title}>{node.title}</span>
          <Text variant="body-small" color="secondary">
            {node.open} open
          </Text>
          {node.overdue > 0 && (
            <Text variant="body-small" color="danger">
              {node.overdue} overdue
            </Text>
          )}
        </button>
      </div>
      {isOpen && node.children.length > 0 && (
        <ul className={styles.children}>
          {node.children.map(child => (
            <Node key={child.id} {...props} node={child} />
          ))}
        </ul>
      )}
    </li>
  );
}

/** The nodes with their numbers; a click chooses one. */
export function ProjectTree(props: TreeProps & { tree: ProjectTreeNode }) {
  const { tree, ...rest } = props;
  return (
    <ul className={styles.root}>
      <Node node={tree} {...rest} />
    </ul>
  );
}
