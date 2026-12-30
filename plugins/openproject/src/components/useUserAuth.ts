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

import { useMemo, useSyncExternalStore } from 'react';
import { configApiRef, useApi } from '@backstage/core-plugin-api';
import { type OpenProjectApi, openProjectApiRef } from '../api';
import { type UserAuthSnapshot, UserAuthState } from '../userAuth';

/** One for the API of the app, so that all cards share it. */
const states = new WeakMap<OpenProjectApi, UserAuthState>();

function stateOf(api: OpenProjectApi): UserAuthState {
  let state = states.get(api);
  if (!state) {
    state = new UserAuthState(api);
    states.set(api, state);
  }
  return state;
}

/** Whether OpenProject is used with the account of the user. */
export const useIsUserIdentity = (): boolean =>
  useApi(configApiRef).getOptionalString('openproject.identity') === 'user';

/** The authorization of the user. Only for `identity: user`. */
export function useUserAuth(): UserAuthSnapshot & {
  state: UserAuthState;
} {
  const state = stateOf(useApi(openProjectApiRef));
  const snapshot = useSyncExternalStore(state.subscribe, state.getSnapshot);
  return { ...snapshot, state };
}

const noSubscription = () => () => {};

/**
 * The API for the cards. It is another object after the user connected, so
 * whatever was read with the old one is read again.
 */
export function useOpenProjectApi(): OpenProjectApi {
  const api = useApi(openProjectApiRef);
  const isUser = useIsUserIdentity();
  const revision = useSyncExternalStore(
    isUser ? stateOf(api).subscribe : noSubscription,
    () => (isUser ? stateOf(api).getSnapshot().revision : 0),
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => Object.create(api), [api, revision]);
}
