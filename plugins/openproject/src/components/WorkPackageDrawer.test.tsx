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
import {
  createApi,
  detail,
  pageOf,
  renderOnEntity,
  workPackage,
} from '../__testUtils__/render';
import { WorkPackagesContent } from './WorkPackagesContent';

const findDrawer = (id = 92) =>
  screen.findByRole('complementary', { name: `Work package #${id}` });
const address = () => screen.getByTestId('address').textContent;

const notFound = Object.assign(new Error('Not found'), {
  response: { status: 404 },
});

describe('the drawer', () => {
  it('opens from the title and keeps the filters in the address', async () => {
    const api = createApi();
    await renderOnEntity(WorkPackagesContent, api, { address: '/?type=7' });

    await userEvent.click(
      await screen.findByRole('link', { name: 'Add the refund endpoint' }),
    );

    const drawer = await findDrawer();
    expect(
      await within(drawer).findByText('Pays the money back.'),
    ).toBeVisible();
    expect(address()).toBe('/?type=7&wp=92');

    await userEvent.click(
      within(drawer).getByRole('button', { name: 'Close the work package' }),
    );
    expect(drawer).not.toBeInTheDocument();
    expect(address()).toBe('/?type=7');
  });

  it('shows every field, the relatives and the relations', async () => {
    const api = createApi();
    api.getWorkPackage.mockResolvedValue(
      detail({
        assignee: { kind: 'user', id: 6, name: 'Dana Miller' },
        accountable: { kind: 'user', id: 7, name: 'Robin Clark' },
        version: '2.0',
        startDate: '2026-01-01',
        dueDate: '2026-01-15',
        percentageDone: 40,
        spentTime: 'PT2H30M',
        parent: { id: 86, subject: 'Launch' },
        children: [{ id: 93, subject: 'Validate', status: 'New' }],
        relations: [
          { type: 'blocks', other: { id: 95, subject: 'Pay', status: 'New' } },
          { type: 'partof', other: { id: 96 } },
          { type: 'blocks', other: { id: 97, subject: 'Ship' } },
        ],
      }),
    );
    await renderOnEntity(WorkPackagesContent, api, { address: '/?wp=92' });

    const drawer = within(await findDrawer());
    await drawer.findByRole('heading', { name: 'Add the refund endpoint' });
    expect(
      drawer.getAllByRole('definition').map(item => item.textContent),
    ).toEqual([
      'Feature',
      'In progress',
      'Dana Miller',
      'Robin Clark',
      '2.0',
      '2026-01-01',
      '2026-01-15',
      '40%',
      '2 h 30 min',
    ]);
    const itemsOf = (name: string) =>
      within(drawer.getByRole('region', { name }))
        .getAllByRole('listitem')
        .map(item => item.textContent);
    expect(itemsOf('Parent')).toEqual(['#86 Launch']);
    expect(itemsOf('Children')).toEqual(['#93 Validate New']);
    expect(itemsOf('Blocks')).toEqual(['#95 Pay New', '#97 Ship']);
    expect(itemsOf('Part of')).toEqual(['#96']);
    expect(drawer.getByRole('link', { name: /#96/ })).toHaveAttribute(
      'href',
      'https://op.example.com/work_packages/96',
    );
  });

  it('shows the activity and leads to the older part', async () => {
    const api = createApi();
    api.getActivities.mockResolvedValue({
      items: [
        {
          id: 2,
          user: 'Dana Miller',
          createdAt: '2026-12-02T00:00:00Z',
          commentHtml: '<p>Looks <strong>good</strong></p>',
          changes: ['Status changed from New to In progress'],
        },
      ],
      total: 21,
    });
    await renderOnEntity(WorkPackagesContent, api, { address: '/?wp=92' });

    const activity = within(
      await within(await findDrawer()).findByRole('region', {
        name: 'Activity',
      }),
    );
    expect(await activity.findByText('good')).toBeVisible();
    expect(activity.getByText('Dana Miller')).toBeVisible();
    expect(
      activity.getByText('Status changed from New to In progress'),
    ).toBeVisible();
    expect(
      activity.getByRole('link', { name: /See all in OpenProject/ }),
    ).toHaveAttribute(
      'href',
      'https://op.example.com/work_packages/92/activity',
    );
  });

  it('runs nothing from a description, even when the backend let it through', async () => {
    const api = createApi();
    api.getWorkPackage.mockResolvedValue(
      detail({
        descriptionHtml:
          '<p>Safe</p><script>window.xss = true</script><img src="x" onerror="window.xss = true"><a href="javascript:alert(1)" target="_blank">click</a>',
      }),
    );
    await renderOnEntity(WorkPackagesContent, api, { address: '/?wp=92' });

    const drawer = await findDrawer();
    await within(drawer).findByText('Safe');
    expect(drawer.querySelector('script')).toBeNull();
    expect(drawer.querySelector('[onerror]')).toBeNull();
    expect(within(drawer).getByText('click')).not.toHaveAttribute('href');
  });

  it('says when a work package is not in the projects of the entity', async () => {
    const api = createApi();
    api.getWorkPackage.mockRejectedValue(notFound);
    await renderOnEntity(WorkPackagesContent, api, { address: '/?wp=7' });

    expect(
      await within(await findDrawer(7)).findByText('Not found'),
    ).toBeVisible();
    expect(api.getActivities).not.toHaveBeenCalled();
  });

  it('shows another error as it is', async () => {
    const api = createApi();
    api.getWorkPackage.mockRejectedValue(
      new Error('OpenProject could not be read'),
    );
    await renderOnEntity(WorkPackagesContent, api, { address: '/?wp=92' });

    expect(
      await within(await findDrawer()).findByText(
        'OpenProject could not be read',
      ),
    ).toBeVisible();
  });

  it('stays on the same work package when the list changes', async () => {
    const api = createApi();
    api.listWorkPackages.mockResolvedValue(
      pageOf([workPackage()], { total: 41 }),
    );
    await renderOnEntity(WorkPackagesContent, api, { address: '/?wp=92' });
    const drawer = await findDrawer();
    await within(drawer).findByText('Pays the money back.');
    api.listWorkPackages.mockResolvedValue(
      pageOf([workPackage({ id: 5, subject: 'Another one' })], {
        total: 41,
        offset: 2,
      }),
    );

    await userEvent.click(screen.getByRole('button', { name: /next/i }));

    await screen.findByRole('link', { name: 'Another one' });
    expect(address()).toBe('/?wp=92&page=2');
    expect(drawer).toBeInTheDocument();
    expect(api.getWorkPackage).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole('switch', { name: 'Overdue only' }));

    await waitFor(() => expect(address()).toBe('/?wp=92&overdue=true'));
    expect(within(drawer).getByText('Pays the money back.')).toBeVisible();
    expect(api.getWorkPackage).toHaveBeenCalledTimes(1);
  });

  it('never shows the last work package under the number of the next', async () => {
    const api = createApi();
    api.listWorkPackages.mockResolvedValue(
      pageOf([workPackage({ id: 5, subject: 'Another one' })]),
    );
    await renderOnEntity(WorkPackagesContent, api, { address: '/?wp=92' });
    await within(await findDrawer()).findByText('Pays the money back.');
    api.getWorkPackage.mockReturnValue(new Promise(() => {}));

    await userEvent.click(
      await screen.findByRole('link', { name: 'Another one' }),
    );

    await findDrawer(5);
    expect(screen.queryByText('Pays the money back.')).not.toBeInTheDocument();
  });
});

describe('the time spent in the list', () => {
  const column = () =>
    screen.queryByRole('columnheader', { name: /Time spent/ });

  it('is a column when OpenProject tells it', async () => {
    const api = createApi();
    api.listWorkPackages.mockResolvedValue(
      pageOf([workPackage({ spentTime: 'PT2H' })]),
    );
    await renderOnEntity(WorkPackagesContent, api);

    expect(await screen.findByText('2 h')).toBeVisible();
    expect(column()).toBeInTheDocument();
  });

  it('is left out when the bot may not see it', async () => {
    await renderOnEntity(WorkPackagesContent, createApi());

    await screen.findByRole('link', { name: 'Add the refund endpoint' });
    expect(column()).not.toBeInTheDocument();
  });
});
