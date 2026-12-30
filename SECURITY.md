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

The backend calls OpenProject with the API token of one bot account for every
user. The permissions that a person has in OpenProject are not applied.

- Reading and changing projects follows the `openproject.org/project`
  annotation of catalog entities. Whoever can register or edit an entity is
  trusted with every project that the bot is a member of.
- `filter.exclude` of the catalog module affects the import only. It does not
  restrict what the backend reads or changes.

Limit who can register and edit catalog entities, and add the bot only to
projects that may be accessed through Backstage.

## Scope

In scope: the published packages in `plugins/`. The development app and
backend packages in `packages/`, and the OpenProject test server in
`docker/openproject` with its fixed tokens, are for local use only.

Examples of what is in scope: work packages shown to a user who cannot read
the catalog entity; the API token of OpenProject in a log, a response or the
frontend configuration; HTML of a work package that runs a script in
Backstage.
