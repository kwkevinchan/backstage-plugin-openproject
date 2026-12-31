# @kwkevinchan/backstage-plugin-openproject-common

## 0.2.0

### Minor Changes

- 6093fc2: Users can allow Backstage to act for them in OpenProject. With `openproject.identity: user` and an OAuth client in `userAuth`, the backend has routes to connect and disconnect an account, and keeps the tokens encrypted in its database. The default is `identity: bot`, which changes nothing.

  The new option `apiBaseUrl` of an instance is for a backend that reaches OpenProject at another address than the browser.

- f0d0149: With `openproject.identity: user`, pages and actions read and write OpenProject with the account of the user, so the permissions and the author are theirs. An action that another plugin calls for a user uses the account of that user too. Only the plugins in `write.allowedPlugins` still write as the bot; they read as the user, and a read without a user is refused. The import into the catalog, the search and the webhook stay with the bot.

  `responsibleSet` is missing in the result of a work package that a user created with their own account.

## 0.1.1

### Patch Changes

- fbd8f89: A work package without a `type` can be created in a project that has no type
  named `Task`, for example in an OpenProject that is not in English. OpenProject
  chooses the type then.

## 0.1.0

### Minor Changes

- b7a3f1a: Create work packages, add comments and change the status from the page of an
  entity, with `openproject.write.enabled`. Other plugins and AI agents can read
  and change work packages through the actions registry.
- 179c216: Show the tree of OpenProject projects below any entity, with the numbers of
  each part and its work packages, and a card with the progress of the open
  versions.
- 30cf0d0: Import the projects of OpenProject into the catalog as Resources, with
  relations to their subprojects and to the entities that name them. The page of
  a project has a card with the numbers of its subprojects, and the table can
  include the work packages of the subprojects.
- 0c01873: Show the work packages of an entity: a card with the numbers by status for the
  overview, and a tab with a filtered, paged table. The backend reads the entity
  as the user first, so nobody sees the work packages of an entity they cannot
  read.
- 68bf2c2: Create projects with the action `openproject:create-project`, for example from
  a Scaffolder template.
- f2286c3: First version of the four packages: the configuration schema, the entity
  annotations and a client for the OpenProject API.
- 77e4e98: Take the webhook of OpenProject: with `webhookSecret`, changes of work
  packages and projects show at once, on the pages and in the catalog.
- 6239bd0: Open a work package next to the list: its fields, the sanitized description,
  the latest activity, and its parent, children and relations. The list has a
  column with the time spent when the bot may see it.
