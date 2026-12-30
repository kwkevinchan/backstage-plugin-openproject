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

import type { ReactNode } from 'react';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { Button, Flex, Skeleton, Text } from '@backstage/ui';
import { openProjectTranslationRef } from '../translation';
import { describeError, type Translate } from './describeError';
import { useIsUserIdentity, useUserAuth } from './useUserAuth';

function describeFailure(t: Translate, code: string): string {
  switch (code) {
    case 'denied':
      return t('userAuth.denied');
    case 'other_browser':
      return t('userAuth.otherBrowser');
    case 'state_invalid':
      return t('userAuth.stateInvalid');
    default:
      return t('userAuth.failed');
  }
}

/** Why the last attempt to connect or to disconnect failed. */
function Problem() {
  const { t } = useTranslationRef(openProjectTranslationRef);
  const { error, failure } = useUserAuth();
  const text = failure
    ? describeFailure(t, failure)
    : error && describeError(t, error);
  return text ? (
    <Text variant="body-small" color="danger" role="alert">
      {text}
    </Text>
  ) : null;
}

function ConnectPrompt() {
  const { t } = useTranslationRef(openProjectTranslationRef);
  const { status, state } = useUserAuth();
  const isExpired = status?.status === 'expired';
  return (
    <Flex
      direction="column"
      gap="2"
      align="start"
      data-testid="openproject-connect"
    >
      <Text variant="body-small">
        {isExpired ? t('userAuth.expired') : t('userAuth.notConnected')}
      </Text>
      <Problem />
      <Button size="small" variant="secondary" onPress={() => state.connect()}>
        {isExpired ? 'Reconnect' : 'Connect'}
      </Button>
    </Flex>
  );
}

function Gate(props: UserAuthGateProps) {
  const { children, frame = prompt => prompt, keepsInput } = props;
  const { status, error, wasConnected } = useUserAuth();
  if (!status) {
    return (
      <>{frame(error ? <Problem /> : <Skeleton width="60%" height={20} />)}</>
    );
  }
  const isConnected = status.status === 'connected';
  // What the user has typed must not go away with the authorization.
  const isKept = keepsInput && wasConnected && status.status === 'expired';
  return (
    <>
      {!isConnected && frame(<ConnectPrompt />)}
      {(isConnected || isKept) && children}
    </>
  );
}

interface UserAuthGateProps {
  children: ReactNode;
  /** Puts what is shown instead of the children where it belongs. */
  frame?: (prompt: ReactNode) => ReactNode;
  /** The children have forms, so they stay when the authorization expires. */
  keepsInput?: boolean;
}

/**
 * With `identity: user`, shows how to connect OpenProject instead of the
 * children until the user has done it. Otherwise only the children.
 */
export function UserAuthGate(props: UserAuthGateProps) {
  return useIsUserIdentity() ? <Gate {...props} /> : <>{props.children}</>;
}

/** The connected account, with the button to disconnect it. */
export function ConnectedAccount() {
  const { status, state } = useUserAuth();
  if (status?.status !== 'connected') return null;
  return (
    <Flex align="center" gap="2">
      <Text variant="body-small" color="secondary">
        {status.accountName}
      </Text>
      <Button
        size="small"
        variant="tertiary"
        onPress={() => state.disconnect()}
      >
        Disconnect
      </Button>
      <Problem />
    </Flex>
  );
}
