/*
 * Copyright 2026 The backstage-plugin-openproject Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { createTranslationRef } from '@backstage/frontend-plugin-api';

/**
 * The sentences of the plugin, in English and Traditional Chinese (`zh-TW`).
 * Short labels, such as buttons and column headers, are always in English and
 * not in here.
 *
 * @alpha
 */
export const openProjectTranslationRef = createTranslationRef({
  id: 'plugin.openproject',
  messages: {
    activityList: {
      readError: 'The activity could not be read',
    },
    commentForm: {
      description:
        'Markdown. OpenProject shows the account of Backstage as the author, and your name above the comment.',
      descriptionAsUser: 'Markdown. OpenProject shows you as the author.',
    },
    createWorkPackage: {
      maybeCreated: 'The work package may have been created',
      notCreated: 'The work package was not created',
      projectsReadError: 'The projects could not be read',
    },
    filterBar: {
      staleOption: '#{{id}} (not in these projects)',
    },
    overviewCard: {
      empty: 'This project has no work packages yet.',
      emptyQuery: 'The OpenProject query #{{id}} finds no work packages.',
      readError: 'The work packages could not be read',
    },
    projectTree: {
      empty: 'Nothing here leads to an OpenProject project that you can see.',
      readError: 'The project tree could not be read',
      tooManyTitle: 'Too many projects for a list',
      tooManyDescription: 'Choose a part of the tree to see its work packages.',
    },
    subprojectsCard: {
      empty: 'No work packages',
      readError: 'The subprojects could not be read',
    },
    userAuth: {
      denied: 'OpenProject did not authorize Backstage.',
      expired: 'The OpenProject authorization has expired.',
      failed:
        'OpenProject could not be connected. The log of the backend has the reason.',
      notConnected: 'Connect OpenProject to see this with your own account.',
      otherBrowser:
        'Another user or another browser started this authorization. Try again.',
      stateInvalid: 'This authorization is no longer valid. Try again.',
    },
    versionsCard: {
      empty: 'No version is open.',
      emptyVersion: 'No work packages',
      readError: 'The versions could not be read',
    },
    workPackageDrawer: {
      noDescription: 'No description.',
      notFoundTitle: 'Not found',
      notFoundDescription:
        'There is no work package #{{id}} in the projects of this entity.',
      readError: 'The work package could not be read',
    },
    workPackagesPanel: {
      created: 'Work package #{{id}} was created',
      nobodyAccountable:
        'Nobody is accountable for it, because OpenProject does not know you in this project.',
      query:
        'Showing the OpenProject query #{{id}}. The filters narrow its result.',
      readError: 'The work packages could not be read',
    },
    workPackagesTable: {
      empty: 'No work packages match the filters.',
    },
    writeError: {
      noAnswer:
        'There was no answer, so the change may have been made. Check the work packages before you send it again.',
    },
    // The same sentences as in the backend, which sends a code with them.
    backendError: {
      accountRefused: 'OpenProject refused the account of Backstage',
      authorizationExpired:
        'The OpenProject authorization has expired. Choose Reconnect, then try again.',
      changeRefused: 'OpenProject refused the change',
      dueDateInQuery:
        'The saved query filters by due date itself, so it cannot be limited to overdue work packages',
      filterInQuery:
        "The saved query filters {{field}} with '{{operator}}', which cannot be combined with another {{field}} filter",
      noPermission: 'You do not have the permission for this in OpenProject',
      notConnected:
        'OpenProject is not connected. Choose Connect, then try again.',
      notFound: 'Not found in OpenProject',
      projectNotAccessible:
        "OpenProject project '{{project}}' not found, or you have no access to it in OpenProject",
      signInRequired: 'Sign in to change work packages',
      statusNotAllowed:
        "Work package #{{id}} cannot get the status '{{status}}'. Possible now: {{allowed}}",
      statusNotAllowedNone:
        "Work package #{{id}} cannot get the status '{{status}}'. Possible now: none",
      unconfirmed:
        'OpenProject did not confirm the change, so it may have been made. Check the work packages before you send it again.',
      unreadable: 'OpenProject could not be read',
    },
  },
  translations: {
    'zh-TW': () => import('./translations/zh-TW'),
  },
});
