# @kwkevinchan/backstage-plugin-scaffolder-backend-module-openproject

Optional backend module of the Scaffolder: forwards the four OpenProject write
actions to `@kwkevinchan/backstage-plugin-openproject-backend` so refusal
reasons appear directly on Scaffolder task pages instead of only the HTTP
status code.

```ts
// packages/backend/src/index.ts
backend.add(
  import('@kwkevinchan/backstage-plugin-scaffolder-backend-module-openproject'),
);
```

See the [README of the repository](https://github.com/kwkevinchan/backstage-plugin-openproject#readme)
for the configuration and the state of the project.
