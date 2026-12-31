# @kwkevinchan/backstage-plugin-catalog-backend-module-openproject

## 0.1.1

### Patch Changes

- Updated dependencies [6093fc2]
- Updated dependencies [f0d0149]
  - @kwkevinchan/backstage-plugin-openproject-common@0.2.0

## 0.1.0

### Minor Changes

- 30cf0d0: Import the projects of OpenProject into the catalog as Resources, with
  relations to their subprojects and to the entities that name them. The page of
  a project has a card with the numbers of its subprojects, and the table can
  include the work packages of the subprojects.
- f2286c3: First version of the four packages: the configuration schema, the entity
  annotations and a client for the OpenProject API.
- 77e4e98: Take the webhook of OpenProject: with `webhookSecret`, changes of work
  packages and projects show at once, on the pages and in the catalog.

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
