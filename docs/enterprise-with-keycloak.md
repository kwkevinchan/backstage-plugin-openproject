# Enterprise edition with tokens from Keycloak

An OpenProject with an OpenID Connect provider also accepts the access tokens of
that provider. The provider is an Enterprise add-on. Backstage then asks Keycloak
for the tokens, and people who are signed in to Keycloak connect without a
consent page of OpenProject.

> **Not tested with a real Enterprise edition.** The part with Keycloak was
> tried with Keycloak 26.8.2. OpenProject was a stand-in that checks a token as
> described below. Try it before you rely on it.

An Enterprise edition also works with its own OAuth application, as in the
[README](../README.md#users-with-their-own-account).

## What OpenProject asks of a token

1. OpenProject has Keycloak as an OpenID Connect provider, with its `jwks_uri`.
2. The token is signed with RS256, RS384 or RS512, and `iss` is the realm.
3. `aud` contains the client id that OpenProject has in Keycloak.
4. `scope` contains `api_v3`.
5. `sub` belongs to a user of OpenProject. That is so after the user has signed
   in to OpenProject with Keycloak once. An administrator can also set the
   `identityUrl` of the user through the API, as `<provider>:<sub>`.

## Keycloak

Add a client scope `api_v3` with _Include in token scope_, and a client for
Backstage:

- _Client authentication_: on
- _Valid redirect URI_:
  `https://backstage.example.com/api/openproject/auth/callback`
- An audience mapper that adds the client of OpenProject to the access token
- `api_v3` as an optional client scope

**Leave out `offline_access`.** Without it, a refresh token ends with the
sign-in at Keycloak. With it, a leaked one works for much longer.

## Backstage

```yaml
openproject:
  identity: user
  instances:
    - name: default
      baseUrl: https://openproject.example.com
      token: ${OPENPROJECT_TOKEN}
      userAuth:
        authorizationUrl: https://keycloak.example.com/realms/<realm>/protocol/openid-connect/auth
        tokenUrl: https://keycloak.example.com/realms/<realm>/protocol/openid-connect/token
        revocationUrl: https://keycloak.example.com/realms/<realm>/protocol/openid-connect/revoke
        clientId: backstage-openproject
        clientSecret: ${KEYCLOAK_CLIENT_SECRET}
        scopes: [api_v3] # no offline_access
        encryptionKey: ${OPENPROJECT_TOKEN_KEY}
        storeRefreshToken: true
```

`storeRefreshToken: true` makes sense here, because an access token of Keycloak
lives for 5 minutes by default.

## How long a connection lasts

A user has to press _Reconnect_ when their sign-in at Keycloak has ended: after
_SSO Session Idle_ (30 minutes by default) in which nobody used the connection,
or after _SSO Session Max_ (10 hours by default). While they are still signed in,
one click is enough. The limits `refreshIdleDays` and `refreshMaxDays` of the
plugin are longer, so they rarely matter here.

## When tokens may have leaked

1. In Keycloak, sign out the sessions of the realm. No refresh token works after
   that.
2. Set a new secret for the client, and a new `encryptionKey`. Empty the table
   `user_tokens` in the database of the plugin.

An access token that is already out there works until it expires, because
OpenProject only checks its signature.

## What was tried

With Keycloak 26.8.2, the code of the plugin and the stand-in for the API:

- The token has the signature, `iss`, `aud`, `scope` and `sub` from above.
- The plugin connects, gets a new token when the old one has expired, and
  connects again during the same sign-in.
- After the session was ended by an administrator, or reached its maximum,
  Keycloak refuses the refresh token, and the user has to press _Reconnect_.
