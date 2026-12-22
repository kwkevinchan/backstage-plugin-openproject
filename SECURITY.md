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

## Scope

In scope: the published packages in `plugins/`. The development app and
backend packages in `packages/`, and the OpenProject test server in
`docker/openproject` with its fixed tokens, are for local use only.

Examples of what is in scope: work packages shown to a user who cannot read
the catalog entity; the API token of OpenProject in a log, a response or the
frontend configuration; HTML of a work package that runs a script in
Backstage.
