# @kwkevinchan/backstage-plugin-search-backend-module-openproject

Backend module of the search: indexes the work packages of the OpenProject
projects that are in the catalog. It needs
`@kwkevinchan/backstage-plugin-catalog-backend-module-openproject`, which
imports the projects.

```ts
// packages/backend/src/index.ts
backend.add(
  import('@kwkevinchan/backstage-plugin-search-backend-module-openproject'),
);
```

See the [README of the repository](https://github.com/kwkevinchan/backstage-plugin-openproject#readme)
for the configuration and the state of the project.
