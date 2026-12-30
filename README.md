# Backstage plugins for OpenProject

Backstage plugins that bring [OpenProject](https://www.openproject.org/) work packages into Backstage.

> **Acknowledgements:** This project stands on the design of two Backstage
> plugins for Jira. The entity card and the work package table follow
> [Roadie's Jira plugin](https://github.com/RoadieHQ/roadie-backstage-plugins/tree/main/plugins/frontend/backstage-plugin-jira),
> and the backend structure follows
> [Axis Communications' jira-dashboard](https://github.com/AxisCommunications/backstage-plugins/tree/main/plugins/jira-dashboard-backend).
> Thank you to both teams.

## Packages

| Package                                                               | Purpose                                                                                     |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `@kwkevinchan/backstage-plugin-openproject-common`                    | Shared types, annotation helpers and the OpenProject API client                             |
| `@kwkevinchan/backstage-plugin-openproject-backend`                   | Backend routes, permission checks, caching, actions and webhook handling                    |
| `@kwkevinchan/backstage-plugin-openproject`                           | Frontend: entity overview card, work package table, details drawer and project tree         |
| `@kwkevinchan/backstage-plugin-catalog-backend-module-openproject`    | Catalog provider that imports OpenProject projects as `Resource` entities                   |
| `@kwkevinchan/backstage-plugin-search-backend-module-openproject`     | Search collator that indexes the work packages                                              |
| `@kwkevinchan/backstage-plugin-scaffolder-backend-module-openproject` | Optional Scaffolder module that surfaces OpenProject refusal reasons directly on task pages |

## Features

- Shows the work packages of OpenProject projects on any catalog entity with the `openproject.org/project` annotation: the numbers by status on the overview, and a tab with a filtered, paged table.
- Opens a work package next to the table, with its description, latest activity, parent, children and relations. The address of the page leads to the same work package.
- Finds work packages in the search of Backstage, by number or subject.
- Imports the projects of OpenProject into the catalog as Resources, with their subprojects and with the entities that name them. The page of a project shows the numbers of its subprojects.
- Shows the open versions of a project with their progress.
- Shows the tree of projects below any entity, such as a system or the group of a department, with the numbers of each part and the work packages of the part that is chosen.
- Creates work packages, adds comments and changes the status from the page of an entity, when this is turned on.
- Offers actions to read and change work packages to other Backstage plugins and AI agents.
- Lets a Scaffolder template create a project and its first work packages.

The plugins use one OpenProject API token on the backend. What a user can see in Backstage follows their read access to the catalog entity. Read [Who can access which project](#who-can-access-which-project) before you set this up.

Targets OpenProject 17 (Community edition) and Backstage 1.56.

## Who can access which project

The backend uses the token of one bot account for every user. The permissions
that a person has in OpenProject are not applied. Which projects can be read,
and changed when `openproject.write.enabled` is on, follows from the
`openproject.org/project` annotation of the catalog entities. So whoever can
register or edit an entity is trusted with every project that the bot is a
member of.

- Add the bot only to projects that may be accessed through Backstage.
- Limit who can register and edit catalog entities.
- Do not rely on `filter.exclude` of the catalog module for access control. It
  only leaves projects out of the import, and does not restrict what the
  backend reads or changes.

## Configuration

```yaml
openproject:
  annotationPrefix: openproject.org # default
  instances: # exactly one for now
    - name: default
      baseUrl: https://openproject.example.com
      token: ${OPENPROJECT_TOKEN} # API token of a bot account
      webhookSecret: ${OPENPROJECT_WEBHOOK_SECRET} # optional, see Webhook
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
  Name the ones to hide in `exclude`. This affects the import only, see
  [Who can access which project](#who-can-access-which-project).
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

### Webhook

Backstage keeps the answers of OpenProject for 60 seconds, and imports the
projects on a schedule. With a webhook, a change in OpenProject shows at once:

1. Set `webhookSecret` to a long random text.
2. In OpenProject, open _Administration → API and webhooks → Webhooks_ and add
   one with the address
   `https://backstage.example.com/api/openproject/webhook/default`, where
   `default` is the name of the instance, and the same text as _Signature
   secret_.
3. Select the events _Created_ and _Updated_ of projects and of work packages,
   and the comments of work packages. Leave _Internal comment_ out: the plugin
   does not show those.

The backend takes only requests that are signed with the secret. Without
`webhookSecret` the address does not exist.

Two settings of OpenProject matter:

- It waits before it sends the change of a work package, 5 minutes by default,
  to send several changes as one. _Administration → Emails and
  notifications → Aggregation_ sets the time.
- It sends nothing to a private IP address. When Backstage has one, add it to
  the environment variable `OPENPROJECT_SSRF__PROTECTION__IP__ALLOWLIST` of
  OpenProject.

A new project comes at once only when the bot can see it from the start: when
it is public, or created by the bot. OpenProject sends nothing when somebody
adds the bot to it, so another one comes with the schedule of the import, or
when the project is changed again.

When the backend of Backstage runs more than once, one of them gets the
webhook. For the others to know, Backstage needs a shared cache store, such as
Redis. Without one they keep their answers until the time in the cache ends.

OpenProject sends nothing when something is deleted. The schedule of the
import and the time in the cache take care of that.

### Project tree

The tab _Project tree_ starts at the entity. It follows the relations of the
catalog to other entities, and shows the projects that all of them name, with
the subprojects. Each one appears once. The user sees only what they can read
in the catalog.

```yaml
openproject:
  tree:
    # Kinds that get the tab without having the annotation themselves
    showOn:
      - kind: Group
      - kind: System
    relations: [hasPart, hasSubcomponent, ownerOf] # default
    maxDepth: 3 # how many relations to follow in a row
    maxProjectsPerQuery: 50 # more projects than this: numbers, but no list
```

### Changing work packages

Changes are off by default:

```yaml
openproject:
  write:
    enabled: true
    allowedPlugins: [scaffolder] # plugins that may write without a user
```

A user can change the work packages of every entity that they can read in the
catalog, and of its project tree. OpenProject has no way to create a work package for somebody else, so
the bot account is the author of everything. To keep track of the person, the
plugin

- adds the line _Created by &lt;name&gt; through Backstage._ above the description, and
- makes them _Accountable_ for the new work package. It looks for a member of
  the project with the email address of the `User` entity. When there is none,
  the work package is created without, and the page says so.

A comment starts with _Commented by &lt;name&gt; through Backstage._ A change of
status shows only the bot account.

### Actions

The backend registers these in the actions registry of Backstage:

| Action                            | Purpose                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------ |
| `openproject:get-work-package`    | One work package by its number, with description, children and latest comments |
| `openproject:list-work-packages`  | The work packages of an entity, on request with the subprojects                |
| `openproject:create-work-package` | Creates one in a project of an entity                                          |
| `openproject:add-comment`         | Adds a comment                                                                 |
| `openproject:update-status`       | Changes the status, when the workflow allows it                                |
| `openproject:create-project`      | Creates a project, only for a plugin such as the Scaffolder                    |

They use the permissions of the caller in the catalog. The last four exist
only with `openproject.write.enabled`. A plugin that calls them without a user
has to be in `allowedPlugins`; it can name the accountable person in
`responsible`.

`create-project` is only for plugins in `allowedPlugins`, also when they act
for a user. There is no entity yet whose permissions could tell who may create
a project, so whoever may run the template or the workflow may do it.

### Scaffolder templates

A template uses the actions as steps, with nothing else to install:

```yaml
# app-config.yaml
backend:
  actions:
    pluginSources: [openproject]
openproject:
  write:
    enabled: true
    allowedPlugins: [scaffolder]
```

[examples/templates/new-service](examples/templates/new-service/template.yaml)
creates a project, writes its identifier into the `catalog-info.yaml` of the
new service, and creates a first work package. `create-work-package` finds the
project through the entity, so it comes after `catalog:register`, and after a
`debug:wait` of some seconds for the catalog to process the entity.

For your own copy, change two things in the template: `allowedHosts` of the
`RepoUrlPicker` lists the hosts that the form offers and has to match your
`integrations`, and `parent` is the identifier of the project above the new
one. A host other than GitHub also needs another `publish` step.

When an action refuses a step, for example because the identifier is taken,
the page of the task shows only `Request failed with 400 Bad Request` unless
you install the optional
`@kwkevinchan/backstage-plugin-scaffolder-backend-module-openproject` module.
Without it, the log of the backend still has the reason:

```text
Action 'create-project' failed: Identifier has already been taken.
```

With `@kwkevinchan/backstage-plugin-scaffolder-backend-module-openproject`
installed, the task page shows that reason directly (for example,
`Identifier has already been taken.`), with no change to existing templates.
Because the module registers the same four action IDs so Scaffolder prefers
them over the generic action-service wrappers, Backstage logs a harmless
`Template action with ID '…' has already been registered, skipping…` warning
for each of the four IDs whenever the Scaffolder resolves actions for a step,
also for a step or a template that does not use OpenProject.

### Search

The search module indexes the number, subject, type and status of the work
packages. A search for `OP#1234` or for words of the subject leads to the page
of the project with the work package open. Users find only what belongs to
projects that they can read in the catalog, so the module needs the import of
the projects. Work packages of projects that are not imported are left out.

```yaml
openproject:
  search:
    closedWithinDays: 90 # default
search:
  collators:
    openproject:
      schedule: # default: every 10 minutes
        frequency: { minutes: 10 }
        timeout: { minutes: 15 }
```

The index has all open work packages, and the closed ones that changed in the
last `closedWithinDays` days. OpenProject does not tell when a work package was
closed, so a comment on an old one brings it back for that time.

After the first startup, work packages become searchable only after the next
scheduled index run (every 10 minutes by default), because the first run starts
3 seconds after boot before projects are imported into the catalog. With the
default in-memory search engine (Lunr), a backend restart can also require
waiting for the next scheduled run. To index sooner, configure
`search.collators.openproject.schedule` with a shorter `frequency` or set
`initialDelay` longer than the first catalog import; setting `schedule` replaces
the default 3-second initial delay. The backend log line
`Collected N work packages of M OpenProject projects for the search` shows how
many work packages a run indexed.

To add **OpenProject** to the Result Type filter on the search page, first
install `@kwkevinchan/backstage-plugin-search-backend-module-openproject`. Then:

- **New frontend system**: enable the extension in `app-config.yaml` (disabled
  by default):

  ```yaml
  app:
    extensions:
      - search-filter-result-type:openproject
  ```

- **Legacy frontend system**: add the entry to `types` in `SearchType.Accordion`
  on your `SearchPage`:

  ```tsx
  {
    value: 'openproject',
    name: 'OpenProject',
    icon: <RiTaskLine />, // from @remixicon/react, or any other icon
  }
  ```

In both, the filter hides the result counts of all types until the OpenProject
index is built; the counts return once work packages are indexed.

## Installation

Install the backend plugin, and the optional modules that you want:

```sh
yarn --cwd packages/backend add @kwkevinchan/backstage-plugin-openproject-backend
# Optional: the projects in the catalog
yarn --cwd packages/backend add @kwkevinchan/backstage-plugin-catalog-backend-module-openproject
# Optional: the work packages in the search
yarn --cwd packages/backend add @kwkevinchan/backstage-plugin-search-backend-module-openproject
# Optional: show OpenProject refusal reasons directly on Scaffolder task pages
yarn --cwd packages/backend add @kwkevinchan/backstage-plugin-scaffolder-backend-module-openproject
```

Add them to the backend:

```ts
// packages/backend/src/index.ts
backend.add(import('@kwkevinchan/backstage-plugin-openproject-backend'));
// Optional: the projects in the catalog
backend.add(
  import('@kwkevinchan/backstage-plugin-catalog-backend-module-openproject'),
);
// Optional: the work packages in the search
backend.add(
  import('@kwkevinchan/backstage-plugin-search-backend-module-openproject'),
);
// Optional: show OpenProject refusal reasons directly on Scaffolder task pages
backend.add(
  import('@kwkevinchan/backstage-plugin-scaffolder-backend-module-openproject'),
);
```

Install the frontend plugin:

```sh
yarn --cwd packages/app add @kwkevinchan/backstage-plugin-openproject
```

In an app with the new frontend system, add
`@kwkevinchan/backstage-plugin-openproject/alpha` to the features. The cards
and the tabs appear on every entity with the annotation, and the project tree
also on the kinds in `openproject.tree.showOn`.

In an app with the legacy frontend system, add both to the entity page. The
numbers on the card lead to the tab.

```tsx
<EntitySwitch>
  <EntitySwitch.Case if={isOpenProjectAvailable}>
    <EntityOpenProjectOverviewCard />
    <EntityOpenProjectVersionsCard />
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
<EntityLayout.Route
  path="/openproject-tree"
  title="Project tree"
  // The same kinds as in openproject.tree.showOn
  if={entity => entity.kind === 'Group' || isOpenProjectTreeAvailable(entity)}
>
  <EntityOpenProjectTreeContent />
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

### Language

The pages are in English and in Traditional Chinese (`zh-TW`). The plugin
brings both, so there is nothing to register. Descriptions, empty states,
messages and errors are translated. Buttons, column headers and field names
stay in English, and the names of statuses, types and priorities are shown as
OpenProject has them.

An app is in English until it offers another language. In the new frontend
system:

```yaml
# app-config.yaml
app:
  extensions:
    - api:app/app-language:
        config:
          availableLanguages: [en, zh-TW]
          defaultLanguage: zh-TW
```

In the legacy frontend system:

```ts
// packages/app/src/App.tsx
const app = createApp({
  __experimentalTranslations: {
    availableLanguages: ['en', 'zh-TW'],
    defaultLanguage: 'zh-TW',
  },
  // ...
});
```

To change texts or to add a language, register messages for
`openProjectTranslationRef` from
`@kwkevinchan/backstage-plugin-openproject/alpha`. Messages that you register
for `zh-TW` replace the built-in ones as a whole and are not merged with them:
a text that you leave out is in English.

OpenProject itself writes the changes in the activity of a work package, and
the reason when it refuses a change. Both are in the language of the bot
account, for every user of Backstage. Set it to the language of most of your
users. For Traditional Chinese the code has to be exactly `zh-TW`; with `zh`,
OpenProject answers in Simplified Chinese.

## Setting up OpenProject

1. Create a user for the bot, and an API token in its account settings.
2. Create a project role with the permissions _View work packages_ and _View
   spent time_, and add the bot with this role to **every** project that
   Backstage may show. OpenProject does not pass memberships on to
   subprojects. Without _View spent time_, the plugin leaves the time spent
   out. The filter for the assignee offers nobody until the role also has _Add
   work packages_.
3. To change work packages, add the permissions _Add work packages_, _Edit
   work packages_ and _Add comments_ to this role, and give the role a
   workflow for every type: it decides which status can follow which. When
   creating a new role, the form offers _Copy workflow from_—pick an existing
   role that already has a workflow (for example, _Member_) to copy the
   workflows for all types at once (this option is only available when creating
   a new role, not on an existing one). For the accountable person, give the
   bot a **global** role with the permission _View users' mail addresses_, and
   the members the permission _Become assignee/responsible_.
4. To create projects, add _Create projects_ to the global role. For a project
   below another one, the role of the bot in the upper project needs _Create
   subprojects_. The bot becomes a member of what it creates with the role in
   _Administration → Projects → New project_ (_Role given to a non-admin user
   who creates a project_). Make one for it with the permissions of step 3 and
   the four that OpenProject asks for there: _View_ and _Edit project
   attributes_, _View_ and _Manage members_. It needs a workflow too—use _Copy
   workflow from_ as in step 3.
5. OpenProject hides from the bot what is outside its projects. A parent, a
   child or a relation there does not appear in Backstage, and an author the
   bot shares no project with is an _Unknown user_.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md). `yarn openproject:up` starts an
OpenProject with example data in Docker.

## License

[Apache-2.0](LICENSE)
