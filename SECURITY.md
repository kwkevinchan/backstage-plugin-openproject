# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem. Report it
privately with GitHub's private vulnerability reporting:

1. Open the [Security tab](https://github.com/kwkevinchan/backstage-plugin-openproject/security)
   of the repository.
2. Choose **Report a vulnerability** and describe the problem, the affected
   packages and versions, and how to reproduce it.

The maintainer will reply as soon as possible. Once a fix is released, the advisory
is published with credit to the reporter, unless you prefer otherwise.

## Supported versions

Only the latest released version of each package gets security fixes. The
project supports one Backstage release line at a time.

## Trust boundary

With `openproject.identity: bot`, the default, the backend calls OpenProject
with the API token of one bot account for every user. The permissions that a
person has in OpenProject are not applied.

- Reading and changing projects follows the `openproject.org/project`
  annotation of catalog entities. Whoever can register or edit an entity is
  trusted with every project that the bot is a member of.
- `filter.exclude` of the catalog module affects the import only. It does not
  restrict what the backend reads or changes.

Limit who can register and edit catalog entities, and add the bot only to
projects that may be accessed through Backstage.

With `openproject.identity: user`, pages and actions use an OAuth token of the
user, and OpenProject applies their permissions. These limits remain:

- **The database and the `encryptionKey` together give access as every user
  who is connected.** The tokens are encrypted with AES-256-GCM. Keep the key
  out of the backups of the database. By default only access tokens are kept,
  which expire after 2 hours. With `storeRefreshToken: true` a leak lasts until
  the OAuth application is deleted in OpenProject. With tokens from Keycloak and
  without `offline_access`, it lasts until the sign-in at Keycloak ends, by
  default after at most 10 hours. The README has the steps for a leak.
- **A proxy that signs people in to OpenProject with a header can mix them up**
  when it is set up wrong, and then a user connects the account of somebody
  else. Set the secret of the header, and compare the account name that the tab
  with the work packages shows.
- **A token has all rights of the user in the API**, also those of an
  administrator. OpenProject has no scope for reading only or for one project.
- **The search shows results by the permissions in the catalog.** The bot makes
  the index, so a user can find the subject of a work package that they cannot
  see in OpenProject. The imported projects in the catalog are the same case.
- The plugins in `openproject.write.allowedPlugins` write as the bot.
- To lock an account in Keycloak or LDAP does not revoke its tokens. Lock the
  user in OpenProject.

## Scope

In scope: the published packages in `plugins/`. The development app and
backend packages in `packages/`, and the OpenProject test server in
`docker/openproject` with its fixed tokens, are for local use only.

Examples of what is in scope: work packages shown to a user who cannot read
the catalog entity; the API token of OpenProject or a token of a user in a log,
a response or the frontend configuration; an OpenProject account that ends up
with another Backstage user; HTML of a work package that runs a script in
Backstage.
