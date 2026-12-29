---
'@kwkevinchan/backstage-plugin-openproject-backend': patch
'@kwkevinchan/backstage-plugin-openproject-common': patch
'@kwkevinchan/backstage-plugin-scaffolder-backend-module-openproject': patch
---

A work package without a `type` can be created in a project that has no type
named `Task`, for example in an OpenProject that is not in English. OpenProject
chooses the type then.
