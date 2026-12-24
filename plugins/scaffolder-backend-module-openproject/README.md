# @kwkevinchan/backstage-plugin-scaffolder-backend-module-openproject

Optional backend module of the Scaffolder: forwards the four OpenProject write
actions to `@kwkevinchan/backstage-plugin-openproject-backend` so refusal
reasons appear directly on Scaffolder task pages instead of only the HTTP
status code.

```sh
yarn --cwd packages/backend add @kwkevinchan/backstage-plugin-scaffolder-backend-module-openproject
```

```ts
// packages/backend/src/index.ts
backend.add(
  import('@kwkevinchan/backstage-plugin-scaffolder-backend-module-openproject'),
);
```

See the [README of the repository](https://github.com/kwkevinchan/backstage-plugin-openproject#readme)
for the installation and the configuration.
