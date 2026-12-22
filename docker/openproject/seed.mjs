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

/**
 * The example data of the OpenProject test server, added through its API.
 *
 *   engineering            only structure: a division, not a piece of software
 *   └── payments           6 work packages
 *       ├── payment-api    16 work packages
 *       └── payment-web    8 work packages
 *   internal-notes         for the exclude filter of the catalog provider
 *   └── internal-drafts
 *   marketing              public, the bot is not a member
 *   hidden-plans           private, the bot is not a member; 1 work package
 *   old-shop               archived
 *
 * Dates are fixed, in the past or far in the future, so that tests can count
 * what is overdue. A parent gets its dates from its children.
 */

const PAST = '2026-01-15';
const FUTURE = '2099-12-31';

/** Projects in the order of creation: a parent comes before its children. */
const PROJECTS = [
  { identifier: 'engineering', name: 'Engineering' },
  { identifier: 'payments', name: 'Payments', parent: 'engineering' },
  { identifier: 'payment-api', name: 'Payment API', parent: 'payments' },
  { identifier: 'payment-web', name: 'Payment web', parent: 'payments' },
  { identifier: 'internal-notes', name: 'Internal notes' },
  {
    identifier: 'internal-drafts',
    name: 'Internal drafts',
    parent: 'internal-notes',
  },
  { identifier: 'marketing', name: 'Marketing', public: true, bot: false },
  { identifier: 'hidden-plans', name: 'Hidden plans', bot: false },
  { identifier: 'old-shop', name: 'Old shop', archived: true },
];

const VERSIONS = [
  // Shared: the subprojects of payments can use it too.
  { name: '2.0', project: 'payments', sharing: 'descendants' },
  { name: '1.4', project: 'payment-api', sharing: 'none' },
  { name: '1.3', project: 'payment-api', sharing: 'none', closed: true },
];

const HOSTILE_DESCRIPTION = [
  'Shown on the **checkout** page, see #1.',
  '',
  '<script>window.__openprojectXss = true</script>',
  '<img src="x" onerror="window.__openprojectXss = true">',
  '<a href="javascript:window.__openprojectXss = true">click</a>',
  '',
  '| Card | Result |',
  '| --- | --- |',
  '| expired | error |',
].join('\n');

/**
 * Work packages. Defaults: type Task, status New, nobody assigned.
 * `parent` and `relates` name another work package by its `key`.
 */
const WORK_PACKAGES = {
  'hidden-plans': [
    { key: 'hidden', subject: 'Hidden plan', type: 'Summary task' },
  ],
  payments: [
    {
      key: 'launch',
      subject: 'Launch payments 2.0',
      type: 'Summary task',
      version: '2.0',
    },
    { subject: 'Agree on the refund policy', assignee: 'dana', dueDate: PAST },
    {
      subject: 'Choose the fraud check provider',
      status: 'In progress',
      assignee: 'robin',
      version: '2.0',
      dueDate: FUTURE,
    },
    {
      subject: 'Write the migration plan',
      status: 'In progress',
      assignee: 'Platform team',
      version: '2.0',
    },
    { subject: 'Collect the requirements', status: 'Closed', assignee: 'dana' },
    { subject: 'Compare hosting costs', status: 'Rejected' },
  ],
  'payment-api': [
    {
      key: 'refunds',
      subject: 'Add the refund endpoint',
      type: 'Feature',
      status: 'In progress',
      assignee: 'dana',
      version: '2.0',
      parent: 'launch',
      percentageDone: 40,
    },
    {
      subject: 'Refund: validate the amount',
      dueDate: PAST,
      assignee: 'dana',
      parent: 'refunds',
      version: '2.0',
    },
    {
      subject: 'Refund: write the audit log',
      assignee: 'robin',
      parent: 'refunds',
      version: '2.0',
    },
    {
      key: 'timeout',
      subject: 'Card requests time out under load',
      type: 'Bug',
      assignee: 'robin',
      version: '1.4',
      dueDate: PAST,
    },
    {
      subject: 'Raise the connection pool limit',
      status: 'In progress',
      assignee: 'robin',
      version: '1.4',
      relates: 'timeout',
    },
    {
      subject: 'Retry failed webhooks',
      type: 'Feature',
      version: '1.4',
      assignee: 'Platform team',
    },
    {
      subject: 'Return 409 for a duplicate payment',
      type: 'Bug',
      version: '1.4',
      dueDate: FUTURE,
    },
    { subject: 'Document the error codes', assignee: 'dana' },
    { subject: 'Remove the v1 endpoints', dueDate: PAST },
    { subject: 'Add metrics for each provider', type: 'Feature' },
    { subject: 'Rotate the signing keys' },
    { subject: 'Update the client library', status: 'On hold' },
    {
      subject: 'Upgrade the database driver',
      status: 'Closed',
      version: '1.3',
    },
    {
      subject: 'Fix rounding of small amounts',
      type: 'Bug',
      status: 'Closed',
      version: '1.3',
      assignee: 'dana',
      dueDate: PAST,
    },
    { subject: 'Log the request id', status: 'Closed', version: '1.4' },
    {
      subject: 'Support partial captures',
      type: 'Feature',
      status: 'Rejected',
    },
  ],
  'payment-web': [
    {
      key: 'checkout',
      subject: 'Show card errors in the checkout',
      type: 'Bug',
      status: 'In progress',
      assignee: 'dana',
      version: '2.0',
      description: HOSTILE_DESCRIPTION,
      relates: ['timeout', 'hidden'],
      dueDate: PAST,
    },
    {
      subject: 'Add the refund button',
      type: 'Feature',
      parent: 'launch',
      version: '2.0',
    },
    {
      subject: 'Translate the receipt page',
      parent: 'hidden',
      assignee: 'robin',
    },
    { subject: 'Make the form work with a keyboard', type: 'Bug' },
    {
      subject: 'Show saved cards',
      type: 'Feature',
      status: 'In progress',
      assignee: 'Platform team',
    },
    { subject: 'Test the checkout on phones' },
    { subject: 'Replace the old icons', status: 'Closed' },
    {
      subject: 'Remove the survey banner',
      status: 'Closed',
      assignee: 'robin',
    },
  ],
};

class Api {
  constructor(baseUrl, token) {
    this.root = `${baseUrl}/api/v3`;
    this.authorization = `Basic ${btoa(`apikey:${token}`)}`;
  }

  async request(method, path, body) {
    const response = await fetch(`${this.root}${path}`, {
      method,
      headers: {
        authorization: this.authorization,
        'content-type': 'application/json',
      },
      body: body && JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`${method} ${path}: ${response.status} ${text}`);
    }
    return text ? JSON.parse(text) : undefined;
  }

  /** All elements of a small collection, as a map from one field to the link. */
  async links(path, field) {
    const { _embedded } = await this.request('GET', path);
    return new Map(
      _embedded.elements.map(item => [item[field], item._links.self.href]),
    );
  }
}

const link = href => ({ href });

async function createProjects(api, principals) {
  const projects = new Map();
  for (const { identifier, name, parent, public: isPublic } of PROJECTS) {
    const project = await api.request('POST', '/projects', {
      identifier,
      name,
      public: Boolean(isPublic),
      description: { raw: `Example project ${name}.` },
      _links: parent ? { parent: link(projects.get(parent)) } : {},
    });
    projects.set(identifier, project._links.self.href);
  }

  // Memberships are not inherited, so the bot joins every project.
  const roles = await api.links('/roles', 'name');
  const join = (project, principal, role) =>
    api.request('POST', '/memberships', {
      _links: {
        project: link(projects.get(project)),
        principal: link(principals.get(principal)),
        roles: [link(roles.get(role))],
      },
      _meta: { sendNotifications: false },
    });
  for (const { identifier, bot } of PROJECTS) {
    if (bot !== false) await join(identifier, 'Backstage Bot', 'Backstage bot');
  }
  for (const project of Object.keys(WORK_PACKAGES)) {
    for (const name of ['Dana Miller', 'Robin Chen', 'Platform team']) {
      await join(project, name, 'Member');
    }
  }
  return projects;
}

async function createVersions(api, projects) {
  const versions = new Map();
  for (const { name, project, sharing } of VERSIONS) {
    const version = await api.request('POST', '/versions', {
      name,
      sharing,
      _links: { definingProject: link(projects.get(project)) },
    });
    versions.set(name, version._links.self.href);
  }
  return versions;
}

async function createWorkPackages(api, projects, versions, principals) {
  const types = await api.links('/types', 'name');
  const statuses = await api.links('/statuses', 'name');
  const logins = { dana: 'Dana Miller', robin: 'Robin Chen' };
  const byKey = new Map();

  for (const [project, items] of Object.entries(WORK_PACKAGES)) {
    for (const item of items) {
      const _links = {
        type: link(types.get(item.type ?? 'Task')),
        status: link(statuses.get(item.status ?? 'New')),
      };
      if (item.assignee) {
        _links.assignee = link(
          principals.get(logins[item.assignee] ?? item.assignee),
        );
      }
      if (item.version) {
        _links.targetVersions = [link(versions.get(item.version))];
      }
      if (item.parent) _links.parent = link(byKey.get(item.parent));

      const created = await api.request(
        'POST',
        `${projects
          .get(project)
          .slice('/api/v3'.length)}/work_packages?notify=false`,
        {
          subject: item.subject,
          description: { raw: item.description ?? '' },
          dueDate: item.dueDate ?? null,
          ...(item.percentageDone && { percentageDone: item.percentageDone }),
          _links,
        },
      );
      const href = created._links.self.href;
      if (item.key) byKey.set(item.key, href);
      for (const other of [item.relates ?? []].flat()) {
        await api.request('POST', `/work_packages/${created.id}/relations`, {
          type: 'relates',
          _links: { to: link(byKey.get(other)) },
        });
      }
    }
  }
}

/** A public query of payment-api: its open bugs and features, oldest first. */
async function createQuery(api, projects) {
  const types = await api.links('/types', 'name');
  const filter = (name, operator, values = []) => ({
    _links: {
      filter: link(`/api/v3/queries/filters/${name}`),
      operator: link(`/api/v3/queries/operators/${operator}`),
      values: values.map(link),
    },
  });
  await api.request('POST', '/queries', {
    name: 'Open bugs and features',
    public: true,
    filters: [
      filter('status', 'o'),
      filter('type', '=', [types.get('Bug'), types.get('Feature')]),
    ],
    _links: {
      project: link(projects.get('payment-api')),
      sortBy: [link('/api/v3/queries/sort_bys/id-asc')],
    },
  });
}

/** Adds the example data once. Returns false when it is already there. */
export async function seed(baseUrl, adminToken) {
  const api = new Api(baseUrl, adminToken);
  if ((await api.links('/projects', 'identifier')).has('payments'))
    return false;

  const principals = await api.links('/principals?pageSize=100', 'name');
  const projects = await createProjects(api, principals);
  const versions = await createVersions(api, projects);
  await createWorkPackages(api, projects, versions, principals);
  await createQuery(api, projects);

  // Only now: a closed version and an archived project take no changes.
  for (const { name, closed } of VERSIONS) {
    if (closed) {
      await api.request('PATCH', versions.get(name).slice('/api/v3'.length), {
        status: 'closed',
      });
    }
  }
  for (const { identifier, archived } of PROJECTS) {
    if (archived) {
      await api.request(
        'PATCH',
        projects.get(identifier).slice('/api/v3'.length),
        { active: false },
      );
    }
  }
  return true;
}
