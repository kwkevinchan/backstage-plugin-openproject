# @kwkevinchan/backstage-plugin-openproject-backend

Backend plugin `openproject`: reads OpenProject for the frontend plugin.

```sh
yarn --cwd packages/backend add @kwkevinchan/backstage-plugin-openproject-backend
```

```ts
// packages/backend/src/index.ts
backend.add(import('@kwkevinchan/backstage-plugin-openproject-backend'));
```

> **Acknowledgement:** The structure of this plugin follows the design of
> [Axis Communications' jira-dashboard](https://github.com/AxisCommunications/backstage-plugins/tree/main/plugins/jira-dashboard-backend).
> Thank you to the Axis team.

See the [README of the repository](https://github.com/kwkevinchan/backstage-plugin-openproject#readme)
for the installation and the configuration.
