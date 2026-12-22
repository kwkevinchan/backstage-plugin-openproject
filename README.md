# Backstage plugins for OpenProject

Backstage plugins that bring [OpenProject](https://www.openproject.org/) work packages into Backstage.

> **Status:** under development. Nothing is published to npm yet.

## Packages

| Package                                                            | Purpose                                                                             |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `@kwkevinchan/backstage-plugin-openproject-common`                 | Shared types, annotation helpers and the OpenProject API client                     |
| `@kwkevinchan/backstage-plugin-openproject-backend`                | Backend routes, permission checks, caching, actions and webhook handling            |
| `@kwkevinchan/backstage-plugin-openproject`                        | Frontend: entity overview card, work package table, details drawer and project tree |
| `@kwkevinchan/backstage-plugin-catalog-backend-module-openproject` | Catalog provider that imports OpenProject projects as `Resource` entities           |

## Features

- Shows the work packages of OpenProject projects on any catalog entity with the `openproject.org/project` annotation: the numbers by status on the overview, and a tab with a filtered, paged table.
- Opens a work package next to the table, with its description, latest activity, parent, children and relations. The address of the page leads to the same work package.
- Imports the projects of OpenProject into the catalog as Resources, with their subprojects and with the entities that name them. The page of a project shows the numbers of its subprojects.

## Planned features

- Browse the project tree under any entity.
- Actions for reading, creating and commenting on work packages, for use by other Backstage plugins and AI agents.
- Search collator for work packages.

The plugins use one OpenProject API token on the backend. What a user can see in Backstage follows their read access to the catalog entity.

Targets OpenProject 17 (Community edition) and Backstage 1.56.

## Configuration

```yaml
openproject:
  annotationPrefix: openproject.org # default
  instances: # exactly one for now
    - name: default
      baseUrl: https://openproject.example.com
      token: ${OPENPROJECT_TOKEN} # API token of a bot account
```

The full list of options is in
[`plugins/openproject-backend/config.d.ts`](plugins/openproject-backend/config.d.ts).

Link an entity of any kind to one or more OpenProject projects, by project
identifier:

```yaml
metadata:
  annotations:
    openproject.org/project: payment-api,payment-web
```

With one project, `openproject.org/query-id` can name a saved public query of
OpenProject.

The backend reads the query with the bot account, so it has to be public in
OpenProject. The filters on the page narrow the result of the query.

### Projects in the catalog

The catalog module imports the projects that the bot can see. Each one becomes
a `Resource` of type `openproject-project`:

```yaml
catalog:
  providers:
    openproject:
      default: # the name of the instance
        schedule: # default: every 30 minutes, with a timeout of 3 minutes
          frequency: { minutes: 30 }
          timeout: { minutes: 3 }
        namespace: default # default
        filter:
          exclude: [secret-project] # left out, with everything below
          subtreeOf: [payments] # only these, with everything below
        includeDescription: true # default
        structure: # projects that only give structure, such as a division
          - project: engineering
            entity: group:default/engineering
        structureDepth: 0 # take this many levels as structure; default: 0
        owners: # owners of single projects
          payment-legacy: group:default/legacy
        defaultOwner: group:default/platform # required
        fillSpecSystem: false # default
```

- **Everybody who can read the catalog sees the imported projects**, with
  their name and description, also those that are not public in OpenProject.
  Name the ones to hide in `exclude`.
- **Owner**: the entry in `owners`, or the entity of the closest project above
  that is in `structure`, or `defaultOwner`. A project in `structure` is not
  imported itself. When its entity is not a Group or a User, the owner of that
  entity counts. The bot has to be a member of these projects too.
- **Relations**: a subproject is `partOf` the closest imported project above.
  Any entity with the project annotation is `trackedIn` its projects, and they
  `tracks` it.
- **`fillSpecSystem`** sets `spec.system` of a project when every entity that
  names it is a Component of the same System.
- Every run replaces all projects. One that was deleted or archived leaves the
  catalog with the next run. Owners and Systems are read from the catalog on
  each run, so on the very first one an entity can still be missing; the
  project then has the default owner until the next run.

**Include subprojects** in the table adds the projects below as the catalog
knows them, so what the import leaves out stays out.

## Installation

Add the backend plugin:

```ts
// packages/backend/src/index.ts
backend.add(import('@kwkevinchan/backstage-plugin-openproject-backend'));
// Optional: the projects in the catalog
backend.add(
  import('@kwkevinchan/backstage-plugin-catalog-backend-module-openproject'),
);
```

In an app with the new frontend system, add
`@kwkevinchan/backstage-plugin-openproject/alpha` to the features. The card
and the tab appear on every entity with the annotation.

In an app with the legacy frontend system, add both to the entity page. The
numbers on the card lead to the tab.

```tsx
<EntitySwitch>
  <EntitySwitch.Case if={isOpenProjectAvailable}>
    <EntityOpenProjectOverviewCard />
  </EntitySwitch.Case>
</EntitySwitch>

// On the page of a Resource: the subprojects
<EntitySwitch>
  <EntitySwitch.Case if={hasOpenProjectSubprojects}>
    <EntityOpenProjectSubprojectsCard />
  </EntitySwitch.Case>
</EntitySwitch>

<EntityLayout.Route
  path="/openproject"
  title="OpenProject"
  if={isOpenProjectAvailable}
>
  <EntityOpenProjectContent />
</EntityLayout.Route>
```

The catalog graph shows only relations that it knows. Add `trackedIn` and
`tracks` to its API; it uses these names as the labels:

```ts
createApiFactory(
  catalogGraphApiRef,
  new DefaultCatalogGraphApi({
    knownRelations: [...ALL_RELATIONS, 'trackedIn', 'tracks'],
    knownRelationPairs: [...ALL_RELATION_PAIRS, ['trackedIn', 'tracks']],
    defaultRelationTypes: { exclude: [] },
  }),
);
```

## Setting up OpenProject

1. Create a user for the bot, and an API token in its account settings.
2. Create a project role with the permissions _View work packages_ and _View
   spent time_, and add the bot with this role to **every** project that
   Backstage may show. OpenProject does not pass memberships on to
   subprojects. Without _View spent time_, the plugin leaves the time spent
   out.
3. OpenProject hides from the bot what is outside its projects. A parent, a
   child or a relation there does not appear in Backstage, and an author the
   bot shares no project with is an _Unknown user_.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md). `yarn openproject:up` starts an
OpenProject with example data in Docker.

## License

[Apache-2.0](LICENSE)
