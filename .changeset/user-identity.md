---
'@kwkevinchan/backstage-plugin-openproject-backend': minor
'@kwkevinchan/backstage-plugin-openproject-common': minor
'@kwkevinchan/backstage-plugin-scaffolder-backend-module-openproject': patch
---

With `openproject.identity: user`, pages and actions read and write OpenProject with the account of the user, so the permissions and the author are theirs. An action that another plugin calls for a user uses the account of that user too. Only the plugins in `write.allowedPlugins` still write as the bot; they read as the user, and a read without a user is refused. The import into the catalog, the search and the webhook stay with the bot.

`responsibleSet` is missing in the result of a work package that a user created with their own account.
