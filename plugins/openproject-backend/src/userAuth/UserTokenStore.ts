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

import {
  type DatabaseService,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';

type Database = Awaited<ReturnType<DatabaseService['getClient']>>;

const TOKENS = 'user_tokens';
const STATES = 'user_auth_states';

/** A row of `user_tokens`. The tokens are encrypted. */
export interface UserTokenRow {
  instance_name: string;
  user_entity_ref: string;
  account_name: string;
  access_token: string | null;
  access_token_expires_at: string | null;
  refresh_token: string | null;
  authorized_at: string;
  last_used_at: string;
  /** Tokens that are still here wait to be revoked. */
  ended: 'expired' | 'disconnected' | null;
}

/** A row of `user_auth_states`. */
export interface AuthStateRow {
  state: string;
  instance_name: string;
  user_entity_ref: string;
  code_verifier: string;
  return_to: string | null;
  expires_at: string;
}

/** What {@link UserTokenStore.exclusive} lets a caller do with the row. */
export interface LockedRow {
  row: UserTokenRow | undefined;
  update(fields: Partial<UserTokenRow>): Promise<void>;
  delete(): Promise<void>;
}

/** The tables of the user authorization, for one OpenProject instance. */
export class UserTokenStore {
  /** The last one in the queue of each user in this process. */
  private readonly queues = new Map<string, Promise<unknown>>();

  private constructor(
    private readonly db: Database,
    private readonly instance: string,
  ) {}

  static async create(
    database: DatabaseService,
    instance: string,
  ): Promise<UserTokenStore> {
    const db = await database.getClient();
    if (!database.migrations?.skip) {
      await db.migrate.latest({
        directory: resolvePackagePath(
          '@kwkevinchan/backstage-plugin-openproject-backend',
          'migrations',
        ),
      });
    }
    return new UserTokenStore(db, instance);
  }

  async get(userRef: string): Promise<UserTokenRow | undefined> {
    return this.db<UserTokenRow>(TOKENS).where(this.keyOf(userRef)).first();
  }

  /** The rows with a refresh token, or with one that waits to be revoked. */
  async listForCleanUp(): Promise<UserTokenRow[]> {
    return this.db<UserTokenRow>(TOKENS)
      .where({ instance_name: this.instance })
      .andWhere(query =>
        query
          .whereNotNull('refresh_token')
          .orWhere(ended =>
            ended.whereNotNull('ended').whereNotNull('access_token'),
          ),
      );
  }

  async markUsed(userRef: string, at: string): Promise<void> {
    await this.db<UserTokenRow>(TOKENS)
      .where(this.keyOf(userRef))
      .update({ last_used_at: at });
  }

  /** Adds or replaces the row of a user. */
  async put(row: Omit<UserTokenRow, 'instance_name'>): Promise<void> {
    await this.queued(row.user_entity_ref, async () => {
      await this.db<UserTokenRow>(TOKENS)
        .insert({ ...row, instance_name: this.instance })
        .onConflict(['instance_name', 'user_entity_ref'])
        .merge();
    });
  }

  /**
   * Runs `work` while nobody else changes the row of the user, neither in this
   * process nor in another one. SQLite has no lock for a row, but there is
   * only one process then.
   */
  async exclusive<T>(
    userRef: string,
    work: (locked: LockedRow) => Promise<T>,
  ): Promise<T> {
    return this.queued(userRef, () =>
      this.db.transaction(async trx => {
        const key = this.keyOf(userRef);
        const row = await trx<UserTokenRow>(TOKENS)
          .where(key)
          .forUpdate()
          .first();
        return work({
          row,
          update: async fields => {
            await trx<UserTokenRow>(TOKENS).where(key).update(fields);
          },
          delete: async () => {
            await trx<UserTokenRow>(TOKENS).where(key).delete();
          },
        });
      }),
    );
  }

  async addState(row: Omit<AuthStateRow, 'instance_name'>): Promise<void> {
    await this.db<AuthStateRow>(STATES).insert({
      ...row,
      instance_name: this.instance,
    });
  }

  /** Returns a state and removes it, so that it works once. */
  async takeState(state: string): Promise<AuthStateRow | undefined> {
    const key = { state, instance_name: this.instance };
    const row = await this.db<AuthStateRow>(STATES).where(key).first();
    const removed = await this.db<AuthStateRow>(STATES).where(key).delete();
    return removed === 1 ? row : undefined;
  }

  async deleteStatesBefore(time: string): Promise<void> {
    await this.db<AuthStateRow>(STATES)
      .where({ instance_name: this.instance })
      .andWhere('expires_at', '<', time)
      .delete();
  }

  private keyOf(userRef: string) {
    return { instance_name: this.instance, user_entity_ref: userRef };
  }

  private async queued<T>(userRef: string, work: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(userRef) ?? Promise.resolve();
    const current = previous.catch(() => {}).then(work);
    this.queues.set(userRef, current);
    try {
      return await current;
    } finally {
      if (this.queues.get(userRef) === current) this.queues.delete(userRef);
    }
  }
}
