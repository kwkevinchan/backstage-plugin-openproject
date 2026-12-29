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

import useAsyncFn from 'react-use/esm/useAsyncFn';
import type { Entity } from '@backstage/catalog-model';
import { useApi } from '@backstage/core-plugin-api';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { Flex, Select, Text } from '@backstage/ui';
import type { WorkPackageDetail } from '@kwkevinchan/backstage-plugin-openproject-common';
import { openProjectApiRef } from '../api';
import { openProjectTranslationRef } from '../translation';
import { describeWriteError, isUnconfirmed } from './writeError';

/** The status of a work package, with those the workflow allows next. */
export function StatusSelect(props: {
  entity: Entity;
  item: WorkPackageDetail;
  /** The status was changed, or may have been. */
  onChange: () => void;
}) {
  const { entity, item, onChange } = props;
  const api = useApi(openProjectApiRef);
  const { t } = useTranslationRef(openProjectTranslationRef);
  const [{ loading, error }, update] = useAsyncFn(
    async (status: string) => {
      try {
        await api.updateStatus(entity, item.id, status);
      } catch (failure) {
        if (isUnconfirmed(failure)) onChange();
        throw failure;
      }
      onChange();
    },
    [api, entity, item.id, onChange],
  );
  const names = (item.allowedStatuses ?? []).map(({ name }) => name);

  return (
    <Flex direction="column" gap="1">
      <Select
        aria-label="Status"
        options={names.map(name => ({ id: name, label: name }))}
        value={item.status.name}
        isDisabled={loading}
        onChange={name => {
          if (name !== null && name !== item.status.name) update(String(name));
        }}
      />
      {error && (
        <Text variant="body-small" color="danger" role="alert">
          {describeWriteError(t, error)}
        </Text>
      )}
    </Flex>
  );
}
