---
'@kwkevinchan/backstage-plugin-openproject-backend': minor
'@kwkevinchan/backstage-plugin-openproject-common': minor
---

Users can allow Backstage to act for them in OpenProject. With `openproject.identity: user` and an OAuth client in `userAuth`, the backend has routes to connect and disconnect an account, and keeps the tokens encrypted in its database. The default is `identity: bot`, which changes nothing.

The new option `apiBaseUrl` of an instance is for a backend that reaches OpenProject at another address than the browser.
