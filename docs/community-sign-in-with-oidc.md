# Sign in to the Community edition through OIDC

The Community edition of OpenProject cannot use an OpenID Connect provider. This
page puts [oauth2-proxy](https://oauth2-proxy.github.io/oauth2-proxy/) in front
of it, so that people sign in with Keycloak and never type a password in
OpenProject.

**The plugins do not need this.** Without it, people sign in to OpenProject as
they always did when they press _Connect_, and everything else works the same.

> **Warning: check your license, and expect it to break.** OpenProject takes the
> name of the user from a header here (`auth_source_sso`). Its documentation
> [calls header sign-in an Enterprise add-on](https://www.openproject.org/docs/system-admin-guide/authentication/kerberos/).
> The Community edition 17.9.12 does not check for a license, but a later version
> may, and then nobody can sign in this way any more. Decide for yourself
> whether you may use it, try every upgrade of OpenProject somewhere else first,
> and keep a local administrator.

## How it works

| Path                                       | Who uses it                                                 | Sign-in at the proxy | Header with the user         |
| ------------------------------------------ | ----------------------------------------------------------- | -------------------- | ---------------------------- |
| Pages, `/oauth/authorize`                  | The browser                                                 | Yes                  | nginx sets it, with a secret |
| `/api/v3`, `/oauth/token`, `/oauth/revoke` | The backend of Backstage, scripts, the pages of OpenProject | No                   | nginx removes it             |

OpenProject checks the second row itself. Its API takes API tokens, OAuth
tokens and the session of the browser, and never the header. So the plugins need
no other address and no `apiBaseUrl`.

**_Authentication required_ has to be on in OpenProject.** Without it, anybody
can read public projects through `/api/v3`.

oauth2-proxy cannot give Backstage a token that OpenProject accepts. The token
still comes from OpenProject, when the user presses _Connect_.

## 1. Users

OpenProject finds the user of the header in LDAP only. Set up an LDAP connection
in OpenProject to the directory that Keycloak uses, and turn on _Automatic user
creation_, so that people who never signed in get in at once.

The user name of Keycloak has to be the same as the login attribute of this LDAP
connection, for example `uid`.

## 2. Keycloak

- A client with _Client authentication_, and the redirect URI
  `https://openproject.example.com/oauth2/callback`.
- An audience mapper that adds the client itself to `aud`.
- The email address of the users has to be verified, or oauth2-proxy answers
  `403`. For users from LDAP, turn on _Trust Email_ in the LDAP provider.

## 3. oauth2-proxy

```ini
--http-address=0.0.0.0:4180
--provider=keycloak-oidc
--oidc-issuer-url=https://keycloak.example.com/realms/<realm>
--client-id=openproject-proxy
--client-secret=<client secret>
--redirect-url=https://openproject.example.com/oauth2/callback
--cookie-secret=<32 random bytes>
--cookie-secure=true
--code-challenge-method=S256
--email-domain=*
--upstream=static://200
--set-xauthrequest=true
--reverse-proxy=true
--trusted-proxy-ip=<address of nginx>
```

## 4. nginx

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

# /oauth/authorize does not read the header and sends the browser to /login.
# There OpenProject signs the user in, but forgets where they came from and
# shows its home page. This remembers it in a cookie, and sends the browser
# there from the home page, once.
map "$cookie_op_return $request_uri" $op_return_cookie {
    default "";
    "~^ /login\?back_url=(?<op_back>%2Foauth%2Fauthorize%3F[^&]+)$" "op_return=$op_back; Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Lax";
    "~^\S+ /login\?" "op_return=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax";
}
map "$uri $cookie_op_return" $op_return_to {
    default "";
    "~^/ (?<op_to>%2Foauth%2Fauthorize%3F\S+)$" "/login?back_url=$op_to";
}

server {
    listen 443 ssl;
    server_name openproject.example.com;
    # ssl_certificate, ssl_certificate_key
    client_max_body_size 256m; # attachments

    location = /oauth2/auth {
        internal;
        proxy_pass http://oauth2-proxy:4180;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Uri $request_uri;
        proxy_set_header Content-Length "";
        proxy_pass_request_body off;
    }
    location /oauth2/ {
        proxy_pass http://oauth2-proxy:4180;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        # Where to go after the sign-in. As a header, because the address of
        # /oauth/authorize has parameters that `?rd=` would cut off.
        proxy_set_header X-Auth-Request-Redirect $request_uri;
    }

    # OpenProject checks these itself.
    location ~ ^/(api/v3|oauth/token|oauth/revoke)(/|$) {
        proxy_set_header X-Remote-User ""; # not passed on
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto https;
        proxy_pass http://openproject:80;
    }

    # Everything else needs a sign-in.
    location / {
        if ($op_return_to) {
            return 302 $op_return_to;
        }
        add_header Set-Cookie $op_return_cookie;
        auth_request /oauth2/auth;
        error_page 401 = /oauth2/start;
        auth_request_set $op_user $upstream_http_x_auth_request_preferred_username;
        proxy_set_header X-Remote-User "$op_user:<header secret>";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto https;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_pass http://openproject:80;
    }
}
```

When the tokens of Keycloak are large, oauth2-proxy splits its cookie. See
[its page about nginx](https://oauth2-proxy.github.io/oauth2-proxy/configuration/integrations/nginx)
for what to add then.

## 5. OpenProject

```sh
OPENPROJECT_HTTPS=true
OPENPROJECT_LOGIN__REQUIRED=true
OPENPROJECT_AUTH__SOURCE__SSO='{ header: X-Remote-User, secret: <header secret>, optional: true, logout_url: "https://openproject.example.com/oauth2/sign_out" }'
```

- **Always set the secret.** Without it, OpenProject believes the header of
  anybody who can reach it.
- `optional: true` keeps the ordinary sign-in for requests without the header. A
  local administrator is not in LDAP and needs it, on a connection that does not
  go through the proxy.

Add the OAuth application for Backstage as in the
[README](../README.md#users-with-their-own-account). The addresses there stay the
same.

## 6. Network

Only nginx may reach OpenProject and oauth2-proxy, for example with a
NetworkPolicy. For the local administrator, use a port forward for as long as it
takes.

## Before you turn it on

Connect once yourself, and compare the account name that Backstage shows above
the list of work packages with your own. A proxy that is set up wrong can sign
people in as somebody else, and Backstage would then get the token of that
person.

Look for everything that uses OpenProject without a browser: webhooks that it
receives, calendar subscriptions, scripts. What uses `/api/v3` keeps working. The
proxy stops the rest, so decide for each path whether it may pass.

## What was tried

This configuration, with OpenProject 17.9.12 (Community), Keycloak 26.8.2 with
users from OpenLDAP, oauth2-proxy 7.15.6 and nginx 1.29.3:

- A user who was never in OpenProject presses _Connect_, signs in to Keycloak,
  and gets to the consent page with all its parameters.
- The token belongs to the right user. A header that the client sends itself
  changes nothing.
- With the session of the browser, a work package can be created and changed,
  and a file attached and downloaded, through `/api/v3`.
- `/oauth/token` and `/oauth/revoke` work without a sign-in at the proxy.

It was tried with HTTP requests, not in a real browser.
