# Contributing

Thanks for your interest. The project is at an early stage, so please open an
issue to discuss larger changes before sending a pull request.

## Workflow

1. Fork the repository and create a branch from `main`.
2. `corepack enable && yarn install` (this also installs the git hooks).
3. Make your change, with tests where it makes sense.
4. Run the checks locally:

   ```sh
   yarn tsc && yarn lint:all && yarn test && yarn build:all
   yarn constraints && yarn boundaries
   yarn prettier:check && yarn build:api-reports
   ```

5. If a published package (`plugins/*`) changes, add a changeset with
   `yarn changeset` and describe the change for users.
6. Open a pull request against `main`.

## Try your change

You need Docker for the OpenProject test server.

```sh
yarn openproject:up   # OpenProject 17.9.12 on http://localhost:8080, with example data
yarn start            # legacy frontend system + backend; `yarn start:next` for the new one
yarn openproject:down # stop OpenProject and remove its data
```

`yarn openproject:up` starts the container, runs `docker/openproject/setup.rb`
in it (settings, the bot account and its role) and adds the projects and work
packages of `docker/openproject/seed.mjs` through the API. The tokens are
fixed and `app-config.yaml` has them as defaults, so there is nothing to
configure. `OPENPROJECT_PORT` moves the server to another port; set
`OPENPROJECT_BASE_URL` for Backstage then.

To look around in OpenProject itself, sign in as `admin` with the password
`admin`.

To try `identity: user`, put this into `app-config.local.yaml`. The OAuth
application is there already. Sign in to OpenProject as `dana` with the password
`Local-development-1`.

```yaml
openproject:
  identity: user
  instances:
    - name: default
      baseUrl: http://localhost:8080
      token: local-development-bot-token
      userAuth:
        authorizationUrl: http://localhost:8080/oauth/authorize
        tokenUrl: http://localhost:8080/oauth/token
        revocationUrl: http://localhost:8080/oauth/revoke
        clientId: local-development-client
        clientSecret: local-development-client-secret
        encryptionKey: a2tra2tra2tra2tra2tra2tra2tra2tra2tra2tra2s=
```

To use another OpenProject, set `OPENPROJECT_BASE_URL` and
`OPENPROJECT_TOKEN`.

## Tests that need OpenProject

The files `*.contract.test.ts` compare the code with a real server. They are
skipped unless `OPENPROJECT_TEST_URL` is set:

```sh
yarn openproject:up
OPENPROJECT_TEST_URL=http://localhost:8080 yarn test --runInBand contract
```

The smoke test drives a real browser against the development apps
(`yarn test:e2e`, `yarn test:e2e:next`). It needs the test server, and
`yarn playwright install chromium` once. It writes screenshots to
`e2e-test-results/<app>`.

## Layout

| Package                                 | Role                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------- |
| `openproject-common`                    | Annotations, configuration reader and OpenProject client; the only package the others share |
| `openproject-backend`                   | Backend plugin `openproject`                                                                |
| `openproject`                           | Frontend plugin, for the legacy and the new frontend system                                 |
| `catalog-backend-module-openproject`    | Backend module of the catalog                                                               |
| `search-backend-module-openproject`     | Backend module of the search                                                                |
| `scaffolder-backend-module-openproject` | Backend module of the scaffolder                                                            |
| `app`, `app-next`, `backend`            | Development apps and backend; private                                                       |

`yarn constraints` (`yarn.config.cjs`) checks that a published package
depends on no other package of this repository than `openproject-common`.
The client runs in Node.js: the frontend talks to the backend plugin only and
never sees the API token.

## Releasing

The maintainer releases from `main`, with
[changesets](https://github.com/changesets/changesets). Each package has its
own version.

1. `yarn changeset version` raises the versions and writes the changelogs. Then
   run `yarn install`, and open a pull request with the result.
2. On the merged `main`, run the **Release** workflow
   (`.github/workflows/release.yml`) with `dry_run: true`. It runs all checks
   and lists the files of each package. It does not publish.
3. Run the workflow again with `dry_run: false`. It runs the same checks,
   publishes the packages with provenance and pushes one tag for each package.
   When a run stops halfway, wait until npm lists the packages that it
   published, then start a new run. It skips the versions that are on npm.

The workflow uses the `npm-release` environment of the repository. The
environment needs the maintainer as a required reviewer, and allows only `main`.
Create it before the first run, because GitHub otherwise creates it without
protection.

- **A package that is on npm** publishes through
  [Trusted Publishing](https://docs.npmjs.com/trusted-publishers). On npmjs.com,
  the package needs a GitHub Actions publisher for this repository, the workflow
  `release.yml` and the environment `npm-release`, with `npm publish` allowed.
- **A new package** cannot have a publisher before its first release. For that
  release, add a short-lived granular token as the secret `NPM_TOKEN` of the
  environment. The token needs read and write access to the `@kwkevinchan`
  scope, and must bypass two-factor authentication. Then set up Trusted
  Publishing for the package and delete the token.
