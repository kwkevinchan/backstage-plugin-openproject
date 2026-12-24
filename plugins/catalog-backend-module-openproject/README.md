# @kwkevinchan/backstage-plugin-catalog-backend-module-openproject

Backend module of the catalog: imports the projects of OpenProject as
`Resource` entities and relates them to the entities that name them. It does
nothing until `catalog.providers.openproject` is set.

```sh
yarn --cwd packages/backend add @kwkevinchan/backstage-plugin-catalog-backend-module-openproject
```

```ts
// packages/backend/src/index.ts
backend.add(
  import('@kwkevinchan/backstage-plugin-catalog-backend-module-openproject'),
);
```

See the [README of the repository](https://github.com/kwkevinchan/backstage-plugin-openproject#readme)
for the installation and the configuration.
