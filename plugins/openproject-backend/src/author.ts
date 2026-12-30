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

import type {
  AuthService,
  BackstageCredentials,
  BackstageServicePrincipal,
} from '@backstage/backend-plugin-api';
import { parseEntityRef, type UserEntity } from '@backstage/catalog-model';
import { InputError, NotAllowedError } from '@backstage/errors';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import { withCode } from './errors';

/** Who is behind a write that the bot does in OpenProject. */
export interface Author {
  /** For the first line of a description or a comment. */
  label: string;
  /** The person to make accountable. */
  email?: string;
}

const pluginOf = ({ subject }: BackstageServicePrincipal): string =>
  subject.replace(/^plugin:/, '');

/** Decides who may write, and finds out who it is. */
export class AuthorReader {
  constructor(
    private readonly options: {
      auth: AuthService;
      catalog: CatalogService;
      /** Ids of the plugins that may write without a user. */
      allowedPlugins: string[];
    },
  ) {}

  /**
   * Returns the author for a write.
   *
   * @throws NotAllowedError when the caller is neither a user nor one of the
   * allowed plugins.
   */
  async read(
    credentials: BackstageCredentials,
    /** Reference of the user that a plugin acts for. */
    responsible?: string,
  ): Promise<Author> {
    const { auth } = this.options;
    if (auth.isPrincipal(credentials, 'user')) {
      if (responsible !== undefined) {
        throw new InputError(
          'Only a plugin can name who is responsible; for a user it is the user',
        );
      }
      const { name, email } = await this.readUser(
        credentials.principal.userEntityRef,
        credentials,
      );
      return { label: name, email };
    }
    if (!auth.isPrincipal(credentials, 'service')) {
      throw withCode(
        new NotAllowedError('Sign in to change work packages'),
        'sign_in_required',
      );
    }

    const plugin = this.checkPlugin(credentials.principal);
    if (responsible === undefined) return { label: `the plugin ${plugin}` };
    const { name, email } = await this.readUser(responsible, credentials);
    return { label: `the plugin ${plugin} for ${name}`, email };
  }

  /**
   * For what only a plugin may do, with or without a user behind it.
   *
   * @throws NotAllowedError when the caller is not one of the allowed plugins.
   */
  checkCalledByPlugin(credentials: BackstageCredentials): void {
    const caller = this.callerOf(credentials);
    if (!caller) {
      throw new NotAllowedError('Only a plugin can do this, not a user');
    }
    this.checkPlugin(caller);
  }

  /** Whether one of the allowed plugins calls, with or without a user. */
  isAllowedPlugin(credentials: BackstageCredentials): boolean {
    const caller = this.callerOf(credentials);
    return (
      caller !== undefined &&
      this.options.allowedPlugins.includes(pluginOf(caller))
    );
  }

  /** The plugin that calls, if it is not a user in person. */
  private callerOf(
    credentials: BackstageCredentials,
  ): BackstageServicePrincipal | undefined {
    const { auth } = this.options;
    if (auth.isPrincipal(credentials, 'user')) {
      return credentials.principal.actor;
    }
    return auth.isPrincipal(credentials, 'service')
      ? credentials.principal
      : undefined;
  }

  private checkPlugin(principal: BackstageServicePrincipal): string {
    const plugin = pluginOf(principal);
    if (!this.options.allowedPlugins.includes(plugin)) {
      throw new NotAllowedError(
        `'${plugin}' is not in openproject.write.allowedPlugins`,
      );
    }
    return plugin;
  }

  /** A user does not have to be in the catalog to sign in. */
  private async readUser(
    userRef: string,
    credentials: BackstageCredentials,
  ): Promise<{ name: string; email?: string }> {
    const ref = parseUserRef(userRef);
    const user = (await this.options.catalog.getEntityByRef(ref, {
      credentials,
    })) as UserEntity | undefined;
    const profile = user?.spec?.profile;
    return {
      name: profile?.displayName ?? user?.metadata.title ?? ref.name,
      email: profile?.email,
    };
  }
}

function parseUserRef(value: string) {
  let ref;
  try {
    ref = parseEntityRef(value, { defaultKind: 'user' });
  } catch {
    throw new InputError(`'${value}' is not the reference of a user`);
  }
  if (ref.kind.toLocaleLowerCase('en-US') !== 'user') {
    throw new InputError(`'${value}' is not the reference of a user`);
  }
  return ref;
}
