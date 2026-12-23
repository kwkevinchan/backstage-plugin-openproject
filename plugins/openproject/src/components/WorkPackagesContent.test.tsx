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
  pageOf,
  renderOnEntity,
  options,
  workPackage,
} from '../__testUtils__/render';
import { WorkPackagesContent } from './WorkPackagesContent';

const row = (name: RegExp) => screen.findByRole('row', { name });
const lastQuery = (api: ReturnType<typeof createApi>) =>
  api.listWorkPackages.mock.calls.at(-1)![1].toString();

describe('WorkPackagesContent', () => {
  it('shows the fields of a work package', async () => {
    const api = createApi();
    api.listWorkPackages.mockResolvedValue(
      pageOf([
        workPackage({
          assignee: { kind: 'group', id: 8, name: 'Platform team' },
          version: '2.0',
          parent: { id: 86, subject: 'Launch' },
          dueDate: '2026-01-15',
          percentageDone: 40,
        }),
      ]),
    );

    await renderOnEntity(WorkPackagesContent, api);

    const item = await row(/Add the refund endpoint/);
    for (const text of [
      'Feature',
      'In progress',
      'Platform team',
      '2.0',
      '#86 Launch',
      '2026-01-15',
      '40%',
    ]) {
      expect(within(item).getByText(text)).toBeInTheDocument();
    }
    expect(within(item).getByRole('link', { name: /#92/ })).toHaveAttribute(
      'href',
      'https://op.example.com/work_packages/92',
    );
    expect(
      screen.queryByRole('columnheader', { name: 'Project' }),
    ).not.toBeInTheDocument();
    expect(lastQuery(api)).toBe('offset=1&pageSize=20');
  });

  it('marks a past due date only while the work package is open', async () => {
    const api = createApi();
    api.listWorkPackages.mockResolvedValue(
      pageOf([
        workPackage({ id: 1, subject: 'Late', dueDate: '2026-01-15' }),
        workPackage({
          id: 2,
          subject: 'Done',
          dueDate: '2026-01-16',
          status: { name: 'Closed', isClosed: true },
        }),
        workPackage({ id: 3, subject: 'Later', dueDate: '2099-01-17' }),
      ]),
    );

    await renderOnEntity(WorkPackagesContent, api);

    await row(/Late$/);
    expect(screen.getByText('2026-01-15')).toHaveAttribute(
      'data-color',
      'danger',
    );
    for (const date of ['2026-01-16', '2099-01-17']) {
      expect(screen.getByText(date)).not.toHaveAttribute(
        'data-color',
        'danger',
      );
    }
  });

  it('names the project when the entity has several', async () => {
    await renderOnEntity(WorkPackagesContent, createApi(), {
      annotations: { 'openproject.org/project': 'payment-api,payment-web' },
    });

    expect(
      await screen.findByRole('columnheader', { name: 'Project' }),
    ).toBeInTheDocument();
  });

  it('starts with the filters of the address', async () => {
    const api = createApi();

    await renderOnEntity(WorkPackagesContent, api, {
      address: '/?status=7&assignee=6,8&q=refund&overdue=true&page=2',
    });

    await row(/Add the refund endpoint/);
    expect(lastQuery(api)).toBe(
      'status=7&assignee=6%2C8&q=refund&overdue=true&offset=2&pageSize=20',
    );
    expect(screen.getByRole('searchbox')).toHaveValue('refund');
    expect(screen.getByRole('switch', { name: 'Overdue only' })).toBeChecked();
  });

  it('writes a filter to the address and returns to the first page', async () => {
    const api = createApi();
    await renderOnEntity(WorkPackagesContent, api, { address: '/?page=2' });
    await row(/Add the refund endpoint/);

    await userEvent.click(screen.getByRole('button', { name: /Type/ }));
    await userEvent.click(await screen.findByRole('option', { name: 'Bug' }));

    await waitFor(() =>
      expect(screen.getByTestId('address')).toHaveTextContent('/?type=7'),
    );
    await waitFor(() =>
      expect(lastQuery(api)).toBe('type=7&offset=1&pageSize=20'),
    );
  });

  it('shows a version filter that is not among the options, and lets it be taken off', async () => {
    const api = createApi();
    await renderOnEntity(WorkPackagesContent, api, { address: '/?version=99' });
    await row(/Add the refund endpoint/);
    expect(lastQuery(api)).toBe('version=99&offset=1&pageSize=20');

    const version = screen.getByRole('button', { name: /Version/ });
    await waitFor(() =>
      expect(version).toHaveTextContent('#99 (not in these projects)'),
    );

    await userEvent.click(version);
    const stale = await screen.findByRole('option', {
      name: '#99 (not in these projects)',
    });
    expect(stale).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getByRole('option', { name: '2.0 (Payments)' }),
    ).toBeInTheDocument();
    await userEvent.click(stale);

    await waitFor(() => expect(lastQuery(api)).toBe('offset=1&pageSize=20'));
    expect(screen.getByTestId('address')).toHaveTextContent(/^\/$/);
  });

  it.each([
    ['Type', 'type', '#5 (not in these projects)'],
    ['Assignee', 'assignee', '#5 (not in these projects)'],
  ])(
    'shows a %s filter that is not among the options, and lets it be taken off',
    async (label, name, text) => {
      const api = createApi();
      await renderOnEntity(WorkPackagesContent, api, {
        address: `/?${name}=5`,
      });
      await row(/Add the refund endpoint/);

      const button = screen.getByRole('button', { name: new RegExp(label) });
      await waitFor(() => expect(button).toHaveTextContent(text));

      await userEvent.click(button);
      await userEvent.click(await screen.findByRole('option', { name: text }));

      await waitFor(() => expect(lastQuery(api)).toBe('offset=1&pageSize=20'));
    },
  );

  it('lets a stale version be taken off when there are no versions at all', async () => {
    const api = createApi();
    api.getFilterOptions.mockResolvedValue({ ...options, versions: [] });
    await renderOnEntity(WorkPackagesContent, api, { address: '/?version=99' });
    await row(/Add the refund endpoint/);

    const version = screen.getByRole('button', { name: /Version/ });
    await waitFor(() =>
      expect(version).toHaveTextContent('#99 (not in these projects)'),
    );
    await userEvent.click(version);
    await userEvent.click(
      await screen.findByRole('option', {
        name: '#99 (not in these projects)',
      }),
    );

    await waitFor(() => expect(lastQuery(api)).toBe('offset=1&pageSize=20'));
  });

  it('adds the subprojects, their filters and a column for the project', async () => {
    const api = createApi();
    await renderOnEntity(WorkPackagesContent, api, { address: '/?page=2' });
    await row(/Add the refund endpoint/);
    expect(api.getFilterOptions.mock.lastCall![1]).toEqual({
      includeSubprojects: false,
    });

    await userEvent.click(
      screen.getByRole('switch', { name: 'Include subprojects' }),
    );

    expect(
      await screen.findByRole('columnheader', { name: 'Project' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('address')).toHaveTextContent(
      '/?includeSubprojects=true',
    );
    await waitFor(() =>
      expect(lastQuery(api)).toBe(
        'includeSubprojects=true&offset=1&pageSize=20',
      ),
    );
    expect(api.getFilterOptions.mock.lastCall![1]).toEqual({
      includeSubprojects: true,
    });
  });

  it('searches after a pause', async () => {
    const api = createApi();
    await renderOnEntity(WorkPackagesContent, api);
    await row(/Add the refund endpoint/);
    const calls = api.listWorkPackages.mock.calls.length;

    await userEvent.type(screen.getByRole('searchbox'), 'pool');

    await waitFor(() =>
      expect(lastQuery(api)).toBe('q=pool&offset=1&pageSize=20'),
    );
    expect(api.listWorkPackages.mock.calls).toHaveLength(calls + 1);
  });

  it('keeps a space at the end while the user goes on typing', async () => {
    const api = createApi();
    await renderOnEntity(WorkPackagesContent, api);
    await row(/Add the refund endpoint/);
    const search = screen.getByRole('searchbox');

    await userEvent.type(search, 'card ');
    await waitFor(() =>
      expect(screen.getByTestId('address')).toHaveTextContent('/?q=card'),
    );
    await userEvent.type(search, 'errors');

    expect(search).toHaveValue('card errors');
    await waitFor(() =>
      expect(lastQuery(api)).toBe('q=card+errors&offset=1&pageSize=20'),
    );
  });

  it('goes to the next page', async () => {
    const api = createApi();
    api.listWorkPackages.mockResolvedValue(
      pageOf([workPackage()], { total: 41 }),
    );
    await renderOnEntity(WorkPackagesContent, api);
    await row(/Add the refund endpoint/);

    await userEvent.click(screen.getByRole('button', { name: /next/i }));

    await waitFor(() => expect(lastQuery(api)).toBe('offset=2&pageSize=20'));
    expect(screen.getByTestId('address')).toHaveTextContent('/?page=2');
  });

  it('tells that a saved query is shown', async () => {
    await renderOnEntity(WorkPackagesContent, createApi(), {
      annotations: {
        'openproject.org/project': 'payment-api',
        'openproject.org/query-id': '128',
      },
    });

    expect(
      await screen.findByText(/Showing the OpenProject query #128/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Status/ })).toHaveTextContent(
      'As in the query',
    );
  });

  it('shows an error', async () => {
    const api = createApi();
    api.listWorkPackages.mockRejectedValue(
      new Error("OpenProject project 'gone' not found"),
    );

    await renderOnEntity(WorkPackagesContent, api);

    expect(
      await screen.findByText("OpenProject project 'gone' not found"),
    ).toBeInTheDocument();
  });
});
