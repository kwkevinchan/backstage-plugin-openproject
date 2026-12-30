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

import type { UserAuthStatus } from '@kwkevinchan/backstage-plugin-openproject-common';
import type { OpenProjectApi } from './api';

/** How often to look whether the user closed the popup. */
const POLL_MS = 500;
const POPUP_FEATURES = 'popup,width=600,height=760';

/** What the backend posts to this page at the end of the authorization. */
interface CallbackMessage {
  type: 'openproject-auth';
  status: 'connected' | 'failed';
  /** Why it failed. */
  code?: string;
}

/** What the cards know about the authorization of the user. */
export interface UserAuthSnapshot {
  /** Missing until the backend has answered. */
  status?: UserAuthStatus;
  /** The status could not be read, or the last action failed. */
  error?: Error;
  /** Code of the backend for an authorization that failed. */
  failure?: string;
  /** The user was connected at some time since this page was opened. */
  wasConnected: boolean;
  /** Goes up with every new connection, to read everything again. */
  revision: number;
}

/**
 * The authorization of the user, once for the whole page: when they connect
 * in one card, all of them follow.
 */
export class UserAuthState {
  private snapshot: UserAuthSnapshot = { wasConnected: false, revision: 0 };
  private readonly listeners = new Set<() => void>();
  private stopWaiting?: () => void;
  /** Number of the last request for the status. */
  private lastRequest = 0;

  constructor(private readonly api: OpenProjectApi) {
    api.onAuthorizationLost = code => this.lose(code);
  }

  readonly getSnapshot = (): UserAuthSnapshot => this.snapshot;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    if (this.listeners.size === 1) this.refresh();
    return () => this.listeners.delete(listener);
  };

  /** Asks the backend for the status. */
  async refresh(): Promise<void> {
    this.lastRequest += 1;
    const request = this.lastRequest;
    let status: UserAuthStatus;
    try {
      status = await this.api.getUserAuthStatus();
    } catch (error) {
      this.update({ error: error as Error });
      return;
    }
    // An older answer can come later than a newer one.
    if (request !== this.lastRequest) return;

    const { status: previous, revision } = this.snapshot;
    if (status.status !== 'connected') {
      this.update({ status, error: undefined });
      return;
    }
    this.stopWaiting?.();
    const isNew = previous !== undefined && previous.status !== 'connected';
    this.update({
      status,
      error: undefined,
      failure: undefined,
      wasConnected: true,
      revision: isNew ? revision + 1 : revision,
    });
  }

  /** A request failed, whatever the status was before. */
  private lose(code: string): void {
    const { status } = this.snapshot;
    if (code === 'authorization_expired') {
      // Another request that failed at the same time was first.
      if (status?.status === 'expired') return;
      if (status?.status === 'connected') {
        // Not from the backend: with a refresh token it still says
        // `connected`, until the next request finds out whether that works.
        this.lastRequest += 1;
        this.update({ status: { ...status, status: 'expired' } });
        return;
      }
    }
    this.refresh();
  }

  /** Lets the user allow Backstage in a popup, or on this page without one. */
  async connect(): Promise<void> {
    this.stopWaiting?.();
    this.update({ error: undefined, failure: undefined });
    // Before anything else: a browser blocks a popup that does not come right
    // with the click.
    const popup = window.open('', 'openproject-auth', POPUP_FEATURES);
    try {
      if (!popup || popup.closed) {
        const { pathname, search, hash } = window.location;
        const { url } = await this.api.startUserAuth(pathname + search + hash);
        window.location.assign(url);
        return;
      }
      const { url, backendOrigin } = await this.api.startUserAuth();
      this.waitFor(popup, backendOrigin);
      popup.location.href = url;
    } catch (error) {
      this.stopWaiting?.();
      popup?.close();
      this.update({ error: error as Error });
    }
  }

  async disconnect(): Promise<void> {
    try {
      await this.api.disconnectUser();
      await this.refresh();
    } catch (error) {
      this.update({ error: error as Error });
    }
  }

  /**
   * Waits for the message of the popup. A page on the way can cut the link
   * between the two windows; then no message comes and the popup looks closed.
   * So the status is read again when the popup seems closed, and whenever the
   * user comes back to this page.
   */
  private waitFor(popup: Window, backendOrigin: string): void {
    const onMessage = ({ origin, data }: MessageEvent) => {
      const message = data as CallbackMessage | undefined;
      if (origin !== backendOrigin || message?.type !== 'openproject-auth') {
        return;
      }
      this.stopWaiting?.();
      if (message.status === 'failed') this.update({ failure: message.code });
      this.refresh();
    };
    const onFocus = () => this.refresh();
    const poll = window.setInterval(() => {
      if (!popup.closed) return;
      window.clearInterval(poll);
      this.refresh();
    }, POLL_MS);
    window.addEventListener('message', onMessage);
    window.addEventListener('focus', onFocus);
    this.stopWaiting = () => {
      window.clearInterval(poll);
      window.removeEventListener('message', onMessage);
      window.removeEventListener('focus', onFocus);
      this.stopWaiting = undefined;
    };
  }

  private update(change: Partial<UserAuthSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...change };
    this.listeners.forEach(listener => listener());
  }
}
