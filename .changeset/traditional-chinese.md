---
'@kwkevinchan/backstage-plugin-openproject': minor
'@kwkevinchan/backstage-plugin-openproject-backend': minor
---

The pages are available in Traditional Chinese. An app that offers the language
`zh-TW` shows the descriptions, empty states, messages and errors of the plugin
in it, with nothing to register. Buttons, column headers and field names stay in
English. An app without the language looks the same as before.

`openProjectTranslationRef` from `/alpha` lets an app change the texts or add
another language. The errors of the backend have the new optional fields `code`
and `params`, which the page finds the translation by; their `message` is
unchanged.
