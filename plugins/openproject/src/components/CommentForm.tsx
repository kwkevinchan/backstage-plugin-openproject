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
import useAsyncFn from 'react-use/esm/useAsyncFn';
import type { Entity } from '@backstage/catalog-model';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { Button, Flex, Text, TextAreaField } from '@backstage/ui';
import { openProjectTranslationRef } from '../translation';
import { describeWriteError, isUnconfirmed } from './writeError';
import { useIsUserIdentity, useOpenProjectApi } from './useUserAuth';

/** Adds a comment to a work package. */
export function CommentForm(props: {
  entity: Entity;
  id: number;
  /** A comment was added, or may have been. */
  onChange: () => void;
}) {
  const { entity, id, onChange } = props;
  const api = useOpenProjectApi();
  const { t } = useTranslationRef(openProjectTranslationRef);
  const isUserIdentity = useIsUserIdentity();
  const [text, setText] = useState('');
  const [{ loading, error }, add] = useAsyncFn(async () => {
    try {
      await api.addComment(entity, id, text.trim());
    } catch (failure) {
      if (isUnconfirmed(failure)) onChange();
      throw failure;
    }
    setText('');
    onChange();
  }, [api, entity, id, text, onChange]);

  return (
    <Flex direction="column" gap="2" align="start">
      <TextAreaField
        label="New comment"
        description={
          isUserIdentity
            ? t('commentForm.descriptionAsUser')
            : t('commentForm.description')
        }
        value={text}
        onChange={setText}
        style={{ width: '100%' }}
      />
      {error && (
        <Text variant="body-small" color="danger" role="alert">
          {describeWriteError(t, error)}
        </Text>
      )}
      <Button
        variant="secondary"
        isDisabled={!text.trim()}
        isPending={loading}
        onPress={() => add()}
      >
        Add comment
      </Button>
    </Flex>
  );
}
