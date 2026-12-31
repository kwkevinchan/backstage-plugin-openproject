# @kwkevinchan/backstage-plugin-scaffolder-backend-module-openproject

## 0.1.2

### Patch Changes

- f0d0149: With `openproject.identity: user`, pages and actions read and write OpenProject with the account of the user, so the permissions and the author are theirs. An action that another plugin calls for a user uses the account of that user too. Only the plugins in `write.allowedPlugins` still write as the bot; they read as the user, and a read without a user is refused. The import into the catalog, the search and the webhook stay with the bot.

  `responsibleSet` is missing in the result of a work package that a user created with their own account.

- Updated dependencies [6093fc2]
- Updated dependencies [f0d0149]
  - @kwkevinchan/backstage-plugin-openproject-common@0.2.0

## 0.1.1

### Patch Changes

- fbd8f89: A work package without a `type` can be created in a project that has no type
  named `Task`, for example in an OpenProject that is not in English. OpenProject
  chooses the type then.
- Updated dependencies [fbd8f89]
  - @kwkevinchan/backstage-plugin-openproject-common@0.1.1

## 0.1.0

### Minor Changes

- ff1a6de: Add the optional Scaffolder backend module so failed OpenProject template steps show the refusal reason directly on the task page.

### Patch Changes

- Updated dependencies [b7a3f1a]
- Updated dependencies [179c216]
- Updated dependencies [30cf0d0]
- Updated dependencies [0c01873]
- Updated dependencies [68bf2c2]
- Updated dependencies [f2286c3]
- Updated dependencies [77e4e98]
- Updated dependencies [6239bd0]
  - @kwkevinchan/backstage-plugin-openproject-common@0.1.0
