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

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ProjectTreeNode } from '@kwkevinchan/backstage-plugin-openproject-common';
import { createApi, project, renderOnEntity } from '../__testUtils__/render';
import { ProjectTreeContent } from './ProjectTreeContent';

const web = { ...project, id: 38, identifier: 'web', name: 'Payment Web' };

const node = (
  id: string,
  title: string,
  change: Partial<ProjectTreeNode> = {},
): ProjectTreeNode => ({
  id,
  title,
  open: 0,
  overdue: 0,
  numbersOnly: false,
  children: [],
  ...change,
});

const tree = node('group:default/team', 'The team', {
  open: 18,
  overdue: 2,
  children: [
    node('component:default/shop', 'Shop', {
      open: 18,
      overdue: 2,
      children: [
        node('project:payment-api', 'Payment API', { project, open: 12 }),
        node('project:web', 'Payment Web', {
          project: web,
          open: 6,
          overdue: 2,
        }),
      ],
    }),
  ],
});

const createTreeApi = (value = tree) => {
  const api = createApi();
  api.getProjectTree.mockResolvedValue(value);
  return api;
};
const lastQuery = (api: ReturnType<typeof createApi>) =>
  Object.fromEntries(api.listWorkPackages.mock.lastCall![1]);
const names = () =>
  screen
    .getAllByRole('button', { name: /open/ })
    .map(button => button.textContent);
const choose = (name: RegExp) =>
  userEvent.click(screen.getByRole('button', { name }));

describe('ProjectTreeContent', () => {
  it('shows the numbers of all nodes and the list of the first', async () => {
    const api = createTreeApi();
    await renderOnEntity(ProjectTreeContent, api, { annotations: {} });

    expect(
      await screen.findByRole('row', { name: /Add the refund endpoint/ }),
    ).toBeVisible();
    expect(names()).toEqual([
      'The team18 open2 overdue',
      'Shop18 open2 overdue',
      'Payment API12 open',
      'Payment Web6 open2 overdue',
    ]);
    expect(lastQuery(api)).toEqual({
      tree: 'true',
      node: 'group:default/team',
      offset: '1',
      pageSize: '20',
    });
    expect(screen.getByRole('columnheader', { name: 'Project' })).toBeVisible();
    // Everything below is always there.
    expect(
      screen.queryByRole('switch', { name: 'Include subprojects' }),
    ).not.toBeInTheDocument();
  });

  it('keeps the chosen node and the filters in the address', async () => {
    const api = createTreeApi();
    await renderOnEntity(ProjectTreeContent, api, {
      address: '/?type=7&page=3&wp=92',
    });
    await screen.findByRole('complementary');

    await choose(/^Payment Web/);

    expect(screen.getByTestId('address')).toHaveTextContent(
      '/?type=7&node=project%3Aweb',
    );
    expect(
      screen.getByRole('button', { name: /^Payment Web/ }),
    ).toHaveAttribute('aria-current', 'true');
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(lastQuery(api)).toMatchObject({
        node: 'project:web',
        type: '7',
        offset: '1',
      }),
    );
    expect(api.getFilterOptions.mock.lastCall![1]).toEqual({
      tree: true,
      node: 'project:web',
    });
  });

  it('opens a work package from anywhere in the tree', async () => {
    const api = createTreeApi();
    await renderOnEntity(ProjectTreeContent, api);

    await userEvent.click(
      await screen.findByRole('link', { name: 'Add the refund endpoint' }),
    );

    await screen.findByRole('complementary');
    expect(api.getWorkPackage.mock.calls[0].slice(1)).toEqual([
      92,
      { tree: true },
    ]);
    await waitFor(() =>
      expect(api.getActivities.mock.calls[0].slice(1)).toEqual([
        92,
        { tree: true },
      ]),
    );
  });

  it('hides and shows what is below a node', async () => {
    await renderOnEntity(ProjectTreeContent, createTreeApi());
    const toggle = await screen.findByRole('button', { name: 'Parts of Shop' });

    await userEvent.click(toggle);
    expect(names()).toHaveLength(2);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(toggle);
    expect(names()).toHaveLength(4);
  });

  it('has no list for a node with too many projects', async () => {
    const api = createTreeApi({ ...tree, numbersOnly: true });
    await renderOnEntity(ProjectTreeContent, api);

    expect(
      await screen.findByText('Too many projects for a list'),
    ).toBeVisible();
    expect(api.listWorkPackages).not.toHaveBeenCalled();

    await choose(/^Shop/);
    expect(
      await screen.findByRole('row', { name: /Add the refund endpoint/ }),
    ).toBeVisible();
  });

  it('creates a work package in a project of the chosen node', async () => {
    const api = createTreeApi();
    await renderOnEntity(ProjectTreeContent, api, {
      annotations: {},
      write: true,
      address: '/?node=component:default/shop',
    });

    await userEvent.click(
      await screen.findByRole('button', { name: 'Create work package' }),
    );
    const dialog = within(await screen.findByRole('dialog'));
    await userEvent.type(dialog.getByLabelText(/Subject/), 'Pay later');
    await userEvent.click(dialog.getByRole('button', { name: /Project/ }));
    expect(
      (await screen.findAllByRole('option')).map(item => item.textContent),
    ).toEqual(['Payment API', 'Payment Web']);
    await userEvent.click(screen.getByRole('option', { name: 'Payment Web' }));
    const submit = dialog.getByRole('button', { name: 'Create' });
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);

    await waitFor(() =>
      expect(api.createWorkPackage.mock.calls[0]?.[1]).toMatchObject({
        project: 'web',
      }),
    );
    // The numbers have changed too.
    await waitFor(() => expect(api.getProjectTree).toHaveBeenCalledTimes(2));
    expect(api.getSummary).not.toHaveBeenCalled();
  });

  it('keeps what was typed when it cannot read the tree again', async () => {
    const api = createTreeApi();
    await renderOnEntity(ProjectTreeContent, api, {
      annotations: {},
      write: true,
    });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Create work package' }),
    );
    const dialog = within(await screen.findByRole('dialog'));
    await userEvent.type(dialog.getByLabelText(/Subject/), 'Pay later');
    await userEvent.click(dialog.getByRole('button', { name: /Project/ }));
    await userEvent.click(
      await screen.findByRole('option', { name: 'Payment API' }),
    );
    const submit = dialog.getByRole('button', { name: 'Create' });
    await waitFor(() => expect(submit).toBeEnabled());
    api.createWorkPackage.mockRejectedValue(new TypeError('Failed to fetch'));
    api.getProjectTree.mockRejectedValue(new Error('It is down'));

    await userEvent.click(submit);

    expect(await screen.findByText('It is down')).toBeInTheDocument();
    expect(
      dialog.getByText('The work package may have been created'),
    ).toBeVisible();
    expect(dialog.getByLabelText(/Subject/)).toHaveValue('Pay later');
  });

  it('says when nothing leads to a project', async () => {
    await renderOnEntity(
      ProjectTreeContent,
      createTreeApi(node('group:default/team', 'The team')),
    );

    expect(
      await screen.findByText(/leads to an OpenProject project/),
    ).toBeVisible();
  });

  it('shows an error', async () => {
    await renderOnEntity(ProjectTreeContent, createApi());

    expect(await screen.findByText('No tree in this test')).toBeVisible();
  });
});
