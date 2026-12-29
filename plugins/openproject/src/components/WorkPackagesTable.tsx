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

import { useMemo } from 'react';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import {
  Cell,
  CellText,
  type ColumnConfig,
  Link,
  Table,
  Text,
} from '@backstage/ui';
import type {
  WorkPackageDto,
  WorkPackagePage,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { openProjectTranslationRef } from '../translation';
import { formatDuration, formatTime } from './format';
import { PAGE_SIZES, useOpenWorkPackage } from './listState';
import { StatusLabel } from './StatusLabel';

/** Today in the time zone of the user, as YYYY-MM-DD. */
function today(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    now.getDate(),
  )}`;
}

const isOverdue = ({ dueDate, status }: WorkPackageDto): boolean =>
  !status.isClosed && dueDate !== undefined && dueDate < today();

const parentText = ({ parent }: WorkPackageDto): string => {
  if (!parent) return '';
  return parent.subject ? `#${parent.id} ${parent.subject}` : `#${parent.id}`;
};

function SubjectLink({ id, subject }: WorkPackageDto) {
  const { hrefOf } = useOpenWorkPackage();
  return (
    <Link href={hrefOf(id)} variant="body-small" truncate title={subject}>
      {subject}
    </Link>
  );
}

const hasSpentTime = ({ spentTime }: WorkPackageDto) => spentTime !== undefined;

const columns: (ColumnConfig<WorkPackageDto> & {
  /** Leaves the column out for some lists. */
  isShown?: (list: {
    items: WorkPackageDto[];
    showProject: boolean;
  }) => boolean;
})[] = [
  {
    id: 'id',
    label: 'Id',
    width: 90,
    cell: ({ id, url }) => (
      <Cell>
        <Link href={url} target="_blank" variant="body-small">
          #{id}
        </Link>
      </Cell>
    ),
  },
  {
    id: 'subject',
    label: 'Subject',
    isRowHeader: true,
    minWidth: 240,
    defaultWidth: '3fr',
    cell: item => (
      <Cell>
        <SubjectLink {...item} />
      </Cell>
    ),
  },
  {
    id: 'project',
    label: 'Project',
    isShown: ({ showProject }) => showProject,
    cell: ({ project }) => <CellText title={project.name} />,
  },
  {
    id: 'type',
    label: 'Type',
    cell: ({ type }) => <CellText title={type} />,
  },
  {
    id: 'status',
    label: 'Status',
    cell: ({ status }) => (
      <Cell>
        <StatusLabel name={status.name} color={status.color} />
      </Cell>
    ),
  },
  {
    id: 'assignee',
    label: 'Assignee',
    cell: ({ assignee }) => <CellText title={assignee?.name ?? ''} />,
  },
  {
    id: 'version',
    label: 'Version',
    cell: ({ version }) => <CellText title={version ?? ''} />,
  },
  {
    id: 'parent',
    label: 'Parent',
    cell: item => <CellText title={parentText(item)} />,
  },
  {
    id: 'dueDate',
    label: 'Due date',
    cell: item => (
      <Cell>
        {isOverdue(item) ? (
          <Text variant="body-small" weight="bold" color="danger">
            {item.dueDate}
          </Text>
        ) : (
          <Text variant="body-small">{item.dueDate}</Text>
        )}
      </Cell>
    ),
  },
  {
    id: 'percentageDone',
    label: '% done',
    width: 90,
    cell: ({ percentageDone }) => (
      <CellText
        title={percentageDone === undefined ? '' : `${percentageDone}%`}
      />
    ),
  },
  {
    id: 'spentTime',
    label: 'Time spent',
    width: 110,
    // OpenProject tells it only to an account that may see logged time.
    isShown: ({ items }) => items.some(hasSpentTime),
    cell: ({ spentTime }) => <CellText title={formatDuration(spentTime)} />,
  },
  {
    id: 'updatedAt',
    label: 'Updated',
    cell: ({ updatedAt }) => <CellText title={formatTime(updatedAt)} />,
  },
];

/** One page of work packages. */
export function WorkPackagesTable(props: {
  page?: WorkPackagePage;
  isPending: boolean;
  /** Tells the project of each work package. */
  showProject: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}) {
  const { page, isPending, showProject, onPageChange } = props;
  const { t } = useTranslationRef(openProjectTranslationRef);
  const columnConfig = useMemo(
    () =>
      columns.filter(
        ({ isShown }) =>
          isShown?.({ items: page?.items ?? [], showProject }) ?? true,
      ),
    [page, showProject],
  );
  const { offset = 1, pageSize = 20, total = 0 } = page ?? {};

  return (
    <Table
      columnConfig={columnConfig}
      data={page?.items}
      isPending={isPending && !page}
      isStale={isPending && Boolean(page)}
      emptyState={<Text>{t('workPackagesTable.empty')}</Text>}
      pagination={{
        type: 'page',
        // The table counts rows from 0, the backend pages from 1.
        offset: (offset - 1) * pageSize,
        pageSize,
        pageSizeOptions: PAGE_SIZES,
        totalCount: total,
        hasPreviousPage: offset > 1,
        hasNextPage: offset * pageSize < total,
        onPreviousPage: () => onPageChange(offset - 1),
        onNextPage: () => onPageChange(offset + 1),
        onPageSizeChange: props.onPageSizeChange,
      }}
    />
  );
}
