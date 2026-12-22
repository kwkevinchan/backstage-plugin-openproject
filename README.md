# Backstage plugins for OpenProject

Backstage plugins that bring [OpenProject](https://www.openproject.org/) work packages into Backstage.

> **Status:** under development. Nothing is published to npm yet.

## Planned packages

| Package | Purpose |
| --- | --- |
| `@kwkevinchan/backstage-plugin-openproject-common` | Shared types, annotation helpers and the OpenProject API client |
| `@kwkevinchan/backstage-plugin-openproject-backend` | Backend routes, permission checks, caching, actions and webhook handling |
| `@kwkevinchan/backstage-plugin-openproject` | Frontend: entity overview card, work package table, details drawer and project tree |
| `@kwkevinchan/backstage-plugin-catalog-backend-module-openproject` | Catalog provider that imports OpenProject projects as `Resource` entities |

## Planned features

- Show the open work packages of an OpenProject project on any catalog entity, using the `openproject.org/project` annotation.
- Open a work package in a side drawer with its description, recent activity, parent, children and relations.
- Import OpenProject projects into the catalog, with subprojects linked through `partOf` / `hasPart`.
- Browse the project tree under any entity.
- Actions for reading, creating and commenting on work packages, for use by other Backstage plugins and AI agents.
- Search collator for work packages.

The plugins use one OpenProject API token on the backend. What a user can see in Backstage follows their read access to the catalog entity.

Targets OpenProject 17 (Community edition) and Backstage 1.56.

## License

[Apache-2.0](LICENSE)
