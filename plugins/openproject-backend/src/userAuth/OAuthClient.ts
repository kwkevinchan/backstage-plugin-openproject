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

import type { OpenProjectUserAuthConfig } from '@kwkevinchan/backstage-plugin-openproject-common';

const TIMEOUT_MS = 15_000;

export interface TokenSet {
  accessToken: string;
  /** Missing when the server does not tell. */
  expiresAt?: Date;
  refreshToken?: string;
}

/** The server does not take the code or the refresh token any more. */
export class InvalidGrantError extends Error {}

/**
 * The part of OAuth 2.0 that is the same for OpenProject and for an identity
 * provider: authorization code with PKCE, refresh and revocation.
 */
export class OAuthClient {
  constructor(
    private readonly options: {
      config: OpenProjectUserAuthConfig;
      redirectUri: string;
      /** The public address of OpenProject. */
      baseUrl: string;
    },
  ) {}

  authorizationUrl(request: { state: string; codeChallenge: string }): string {
    const { config, redirectUri } = this.options;
    const url = new URL(config.authorizationUrl);
    url.search = new URLSearchParams({
      ...Object.fromEntries(url.searchParams),
      response_type: 'code',
      client_id: config.clientId,
      redirect_uri: redirectUri,
      scope: config.scopes.join(' '),
      state: request.state,
      code_challenge: request.codeChallenge,
      code_challenge_method: 'S256',
    }).toString();
    return url.toString();
  }

  async exchangeCode(code: string, codeVerifier: string): Promise<TokenSet> {
    return this.requestToken({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.options.redirectUri,
      code_verifier: codeVerifier,
    });
  }

  async refresh(refreshToken: string): Promise<TokenSet> {
    return {
      // A server that does not send a new one keeps the old one valid.
      refreshToken,
      ...(await this.requestToken({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      })),
    };
  }

  /** Revokes a token. The one that belongs to it stops working too. */
  async revoke(token: string): Promise<void> {
    const { revocationUrl } = this.options.config;
    const response = await this.post(revocationUrl, { token });
    if (!response.ok) {
      throw new Error(`${revocationUrl} answered ${response.status}`);
    }
  }

  private async requestToken(
    params: Record<string, string>,
  ): Promise<TokenSet> {
    const { tokenUrl } = this.options.config;
    const response = await this.post(tokenUrl, params);
    const body = await response.json().catch(() => ({}));
    if (body.error === 'invalid_grant') {
      throw new InvalidGrantError(`${tokenUrl} answered invalid_grant`);
    }
    if (
      !response.ok ||
      typeof body.access_token !== 'string' ||
      !body.access_token
    ) {
      throw new Error(
        `${tokenUrl} answered ${response.status} ${body.error ?? ''}`.trim(),
      );
    }
    return {
      accessToken: body.access_token,
      ...(body.expires_in && {
        expiresAt: new Date(Date.now() + Number(body.expires_in) * 1000),
      }),
      ...(body.refresh_token && { refreshToken: body.refresh_token }),
    };
  }

  private async post(
    url: string,
    params: Record<string, string>,
  ): Promise<Response> {
    const { config, baseUrl } = this.options;
    return fetch(url, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        // The same as in OpenProjectClient, for an address inside the network.
        ...(baseUrl.startsWith('https:') &&
          url.startsWith('http:') && { 'x-forwarded-proto': 'https' }),
      },
      body: new URLSearchParams({
        ...params,
        client_id: config.clientId,
        client_secret: config.clientSecret,
      }),
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }
}
