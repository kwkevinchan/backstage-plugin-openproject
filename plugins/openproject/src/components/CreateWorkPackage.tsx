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

import { type FormEvent, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import useAsyncFn from 'react-use/esm/useAsyncFn';
import type { Entity } from '@backstage/catalog-model';
import { useApi } from '@backstage/core-plugin-api';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  DatePicker,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogTrigger,
  Flex,
  Select,
  TextAreaField,
  TextField,
} from '@backstage/ui';
import type {
  CreateWorkPackageResult,
  ProjectDto,
  ProjectTreeNode,
} from '@kwkevinchan/backstage-plugin-openproject-common';
import { RiAddLine } from '@remixicon/react';
import { openProjectApiRef } from '../api';
import { openProjectTranslationRef } from '../translation';
import { describeError } from './describeError';
import { describeWriteError, isUnconfirmed } from './writeError';

const DEFAULT_TYPE = 'Task';

const projectsOf = (node: ProjectTreeNode): ProjectDto[] => [
  ...(node.project ? [node.project] : []),
  ...node.children.flatMap(projectsOf),
];

interface CreateProps {
  entity: Entity;
  /** Identifiers of the projects that the entity names itself. */
  ownProjects: string[];
  /** The part of the project tree to choose from. */
  node?: ProjectTreeNode;
  onCreated: (result: CreateWorkPackageResult) => void;
  /** Nobody knows whether it was created. */
  onUnconfirmed: () => void;
}

function CreateForm(props: CreateProps) {
  const { entity, ownProjects, node, onCreated, onUnconfirmed } = props;
  const api = useApi(openProjectApiRef);
  const { t } = useTranslationRef(openProjectTranslationRef);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState<string>();
  const [chosenType, setChosenType] = useState<string>();
  // With several projects there is no good guess.
  const [project, setProject] = useState(
    ownProjects.length === 1 ? ownProjects[0] : undefined,
  );

  const projects = useAsync(
    async () =>
      node
        ? projectsOf(node)
        : (await api.getSummary(entity, { includeSubprojects: true })).projects,
    [api, entity, node],
  );
  const types = useAsync(
    async () =>
      project === undefined
        ? []
        : (
            await api.getFilterOptions(entity, {
              ...(node ? { tree: true } : { includeSubprojects: true }),
              project,
            })
          ).types.map(({ name }) => name),
    [api, entity, node, project],
  );
  // Another project can lack the type that was chosen before.
  const typeNames = types.value ?? [];
  const type =
    [chosenType, DEFAULT_TYPE].find(
      name => name !== undefined && typeNames.includes(name),
    ) ?? typeNames[0];

  const [creation, create] = useAsyncFn(async () => {
    try {
      onCreated(
        await api.createWorkPackage(entity, {
          project,
          subject: subject.trim(),
          description: description.trim() || undefined,
          type,
          dueDate,
        }),
      );
    } catch (error) {
      if (isUnconfirmed(error)) onUnconfirmed();
      throw error;
    }
  }, [
    api,
    entity,
    project,
    subject,
    description,
    type,
    dueDate,
    onCreated,
    onUnconfirmed,
  ]);
  const readError = projects.error ?? types.error;
  const isComplete = Boolean(subject.trim() && project && type);

  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (isComplete && !creation.loading) create();
      }}
    >
      <DialogBody>
        <Flex direction="column" gap="4">
          {creation.error && (
            <Alert
              status={isUnconfirmed(creation.error) ? 'warning' : 'danger'}
              icon
              title={
                isUnconfirmed(creation.error)
                  ? t('createWorkPackage.maybeCreated')
                  : t('createWorkPackage.notCreated')
              }
              description={describeWriteError(t, creation.error)}
            />
          )}
          {readError && (
            <Alert
              status="danger"
              icon
              title={t('createWorkPackage.projectsReadError')}
              description={describeError(t, readError)}
            />
          )}
          <TextField
            label="Subject"
            isRequired
            maxLength={255}
            value={subject}
            onChange={setSubject}
          />
          <Select
            label="Project"
            isRequired
            options={(projects.value ?? []).map(({ identifier, name }) => ({
              id: identifier,
              label: name,
            }))}
            value={project ?? null}
            onChange={key => setProject(key === null ? undefined : String(key))}
          />
          <Select
            label="Type"
            isRequired
            isDisabled={typeNames.length === 0}
            options={typeNames.map(name => ({ id: name, label: name }))}
            value={type ?? null}
            onChange={key =>
              setChosenType(key === null ? undefined : String(key))
            }
          />
          <TextAreaField
            label="Description"
            description="Markdown"
            rows={6}
            value={description}
            onChange={setDescription}
          />
          <DatePicker
            label="Due date"
            onChange={date => setDueDate(date?.toString())}
          />
        </Flex>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" slot="close">
          Cancel
        </Button>
        <Button
          type="submit"
          variant="primary"
          isDisabled={!isComplete}
          isPending={creation.loading}
        >
          Create
        </Button>
      </DialogFooter>
    </form>
  );
}

/** A button with the dialog that creates a work package. */
export function CreateWorkPackage(props: CreateProps) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <DialogTrigger isOpen={isOpen} onOpenChange={setIsOpen}>
      <Button variant="primary" iconStart={<RiAddLine />}>
        Create work package
      </Button>
      <Dialog width={560}>
        <DialogHeader>Create work package</DialogHeader>
        <CreateForm
          {...props}
          onCreated={result => {
            setIsOpen(false);
            props.onCreated(result);
          }}
        />
      </Dialog>
    </DialogTrigger>
  );
}
