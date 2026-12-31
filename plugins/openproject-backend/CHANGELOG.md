# @kwkevinchan/backstage-plugin-openproject-backend

## 0.3.0

### Minor Changes

- 6093fc2: Users can allow Backstage to act for them in OpenProject. With `openproject.identity: user` and an OAuth client in `userAuth`, the backend has routes to connect and disconnect an account, and keeps the tokens encrypted in its database. The default is `identity: bot`, which changes nothing.

  The new option `apiBaseUrl` of an instance is for a backend that reaches OpenProject at another address than the browser.

- f0d0149: With `openproject.identity: user`, pages and actions read and write OpenProject with the account of the user, so the permissions and the author are theirs. An action that another plugin calls for a user uses the account of that user too. Only the plugins in `write.allowedPlugins` still write as the bot; they read as the user, and a read without a user is refused. The import into the catalog, the search and the webhook stay with the bot.

  `responsibleSet` is missing in the result of a work package that a user created with their own account.

### Patch Changes

- 818ec90: With `openproject.identity: user`, every OpenProject card shows how to connect or reconnect the OpenProject account of the user, in a popup, or on the page itself when the browser blocks the popup. All cards on the page follow at once. The tab with the work packages names the connected account and has a button to disconnect it. The texts are in English and Traditional Chinese.

  A project that the user cannot see in OpenProject has a message of its own.

- Updated dependencies [6093fc2]
- Updated dependencies [f0d0149]
  - @kwkevinchan/backstage-plugin-openproject-common@0.2.0

## 0.2.0

### Minor Changes

- 1196338: The pages are available in Traditional Chinese. An app that offers the language
  `zh-TW` shows the descriptions, empty states, messages and errors of the plugin
  in it, with nothing to register. Buttons, column headers and field names stay in
  English. An app without the language looks the same as before.

  `openProjectTranslationRef` from `/alpha` lets an app change the texts or add
  another language. The errors of the backend have the new optional fields `code`
  and `params`, which the page finds the translation by; their `message` is
  unchanged.

### Patch Changes

- fbd8f89: A work package without a `type` can be created in a project that has no type
  named `Task`, for example in an OpenProject that is not in English. OpenProject
  chooses the type then.
- Updated dependencies [fbd8f89]
  - @kwkevinchan/backstage-plugin-openproject-common@0.1.1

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

### Patch Changes

- 13806cc: The READMEs thank Roadie and Axis Communications, whose Jira plugins this
  design follows.
- 7fc1f8c: The backend logs why an action refused a call. The Scaffolder shows only the
  status code of the answer, so the reason of a failed template step was lost.
- Updated dependencies [b7a3f1a]
- Updated dependencies [179c216]
- Updated dependencies [30cf0d0]
- Updated dependencies [0c01873]
- Updated dependencies [68bf2c2]
- Updated dependencies [f2286c3]
- Updated dependencies [77e4e98]
- Updated dependencies [6239bd0]
  - @kwkevinchan/backstage-plugin-openproject-common@0.1.0
