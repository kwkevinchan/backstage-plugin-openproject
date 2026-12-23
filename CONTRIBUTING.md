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
