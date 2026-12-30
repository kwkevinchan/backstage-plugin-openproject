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

/** Traditional Chinese, as written in Taiwan. Terms stay in English. */
const messages = {
  'activityList.readError': '無法讀取活動紀錄',
  'commentForm.description':
    '支援 Markdown。OpenProject 上的作者會是 Backstage 的帳號，你的名字會寫在留言上方。',
  'commentForm.descriptionAsUser':
    '支援 Markdown。OpenProject 上的作者會是你本人。',
  'createWorkPackage.maybeCreated': 'Work package 可能已經建立',
  'createWorkPackage.notCreated': '沒有建立 work package',
  'createWorkPackage.projectsReadError': '無法讀取專案',
  'filterBar.staleOption': '#{{id}}（不在這些專案裡）',
  'overviewCard.empty': '這個專案還沒有 work package。',
  'overviewCard.emptyQuery':
    'OpenProject query #{{id}} 沒有找到任何 work package。',
  'overviewCard.readError': '無法讀取 work package',
  'projectTree.empty': '這裡沒有連到任何你看得到的 OpenProject 專案。',
  'projectTree.readError': '無法讀取專案樹',
  'projectTree.tooManyTitle': '專案太多，無法列出',
  'projectTree.tooManyDescription':
    '請在專案樹中選擇其中一部分，查看它的 work package。',
  'subprojectsCard.empty': '沒有 work package',
  'subprojectsCard.readError': '無法讀取子專案',
  'userAuth.denied': 'OpenProject 沒有授權給 Backstage。',
  'userAuth.expired': 'OpenProject 授權已過期。',
  'userAuth.failed': '無法連接 OpenProject，原因請見後端的 log。',
  'userAuth.notConnected': '連接 OpenProject，用你自己的帳號查看。',
  'userAuth.otherBrowser':
    '這次授權是由另一位使用者或另一個瀏覽器開始的，請再試一次。',
  'userAuth.stateInvalid': '這次授權已經失效，請再試一次。',
  'versionsCard.empty': '沒有開啟中的版本。',
  'versionsCard.emptyVersion': '沒有 work package',
  'versionsCard.readError': '無法讀取版本',
  'workPackageDrawer.noDescription': '沒有描述。',
  'workPackageDrawer.notFoundTitle': '找不到',
  'workPackageDrawer.notFoundDescription':
    '這個 entity 的專案裡沒有 work package #{{id}}。',
  'workPackageDrawer.readError': '無法讀取這個 work package',
  'workPackagesPanel.created': '已建立 work package #{{id}}',
  'workPackagesPanel.nobodyAccountable':
    '沒有設定負責人（Accountable），因為 OpenProject 在這個專案裡找不到你。',
  'workPackagesPanel.query':
    '目前顯示 OpenProject query #{{id}} 的結果，篩選條件會再縮小範圍。',
  'workPackagesPanel.readError': '無法讀取 work package',
  'workPackagesTable.empty': '沒有符合篩選條件的 work package。',
  'writeError.noAnswer':
    '沒有收到回應，所以變更可能已經生效。再次送出前，請先檢查 work package。',
  'backendError.accountRefused': 'OpenProject 拒絕了 Backstage 的帳號',
  'backendError.authorizationExpired':
    'OpenProject 授權已過期。請按 Reconnect，再試一次。',
  'backendError.changeRefused': 'OpenProject 拒絕了這次變更',
  'backendError.dueDateInQuery':
    '儲存的 query 本身就依到期日篩選，所以不能再限定為逾期的 work package',
  'backendError.filterInQuery':
    '儲存的 query 用「{{operator}}」篩選 {{field}}，不能再和另一個 {{field}} 篩選條件一起使用',
  'backendError.noPermission': '你在 OpenProject 沒有這項操作的權限',
  'backendError.notConnected':
    '還沒有連接 OpenProject。請按 Connect，再試一次。',
  'backendError.notFound': '在 OpenProject 中找不到',
  'backendError.projectNotAccessible':
    '找不到 OpenProject 專案「{{project}}」，或你在 OpenProject 沒有存取權限',
  'backendError.signInRequired': '請先登入，才能變更 work package',
  'backendError.statusNotAllowed':
    'Work package #{{id}} 不能改成狀態「{{status}}」。現在可以改成：{{allowed}}',
  'backendError.statusNotAllowedNone':
    'Work package #{{id}} 不能改成狀態「{{status}}」。現在沒有可以改的狀態。',
  'backendError.unconfirmed':
    'OpenProject 沒有確認這次變更，所以變更可能已經生效。再次送出前，請先檢查 work package。',
  'backendError.unreadable': '無法讀取 OpenProject',
};

export default messages;
