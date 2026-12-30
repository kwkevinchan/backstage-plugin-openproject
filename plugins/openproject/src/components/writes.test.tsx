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
  options,
  project,
  renderOnEntity,
  summary,
} from '../__testUtils__/render';
import { WorkPackagesContent } from './WorkPackagesContent';

const OPEN = 'Create work package';
const render = (
  api: ReturnType<typeof createApi>,
  setup: Parameters<typeof renderOnEntity>[2] = {},
) => renderOnEntity(WorkPackagesContent, api, { write: true, ...setup });
const findDrawer = async () =>
  within(await screen.findByRole('complementary', { name: /Work package/ }));

/** Opens the dialog and waits until the types are there. */
async function openDialog() {
  await userEvent.click(await screen.findByRole('button', { name: OPEN }));
  return within(await screen.findByRole('dialog', { name: OPEN }));
}

async function choose(field: HTMLElement, option: string) {
  await userEvent.click(field);
  await userEvent.click(await screen.findByRole('option', { name: option }));
}

const failure = (statusCode: number, name: string, message: string) =>
  Object.assign(new Error(message), {
    name: 'ResponseError',
    statusCode,
    cause: { name, message },
  });
const unconfirmed = failure(
  502,
  'OpenProjectUnconfirmedError',
  'OpenProject did not confirm the change',
);

describe('when writing is off', () => {
  it('has nothing to change a work package with', async () => {
    await render(createApi(), { write: false, address: '/?wp=92' });

    const drawer = await findDrawer();
    expect(await drawer.findByText('Pays the money back.')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: OPEN }),
    ).not.toBeInTheDocument();
    expect(drawer.queryByLabelText('New comment')).not.toBeInTheDocument();
    expect(drawer.getByText('In progress')).toBeVisible();
    expect(
      drawer.queryByRole('button', { name: /Status/ }),
    ).not.toBeInTheDocument();
  });
});

describe('creating a work package', () => {
  it('needs a subject and starts with the project of the entity and a task', async () => {
    const api = createApi();
    await render(api);
    const dialog = await openDialog();
    const submit = dialog.getByRole('button', { name: 'Create' });
    expect(submit).toBeDisabled();

    await userEvent.type(dialog.getByLabelText(/Subject/), '  Pay later ');
    await userEvent.type(dialog.getByLabelText(/Description/), 'In parts.');
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);

    const notice = await screen.findByRole('link', {
      name: 'Work package #101 was created',
    });
    expect(notice).toHaveAttribute('href', '/?wp=101');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.createWorkPackage.mock.calls[0][1]).toEqual({
      project: 'payment-api',
      subject: 'Pay later',
      description: 'In parts.',
      type: 'Task',
      dueDate: undefined,
    });
    // The first one, and once more with the new work package.
    expect(api.listWorkPackages).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/Nobody is accountable/)).not.toBeInTheDocument();
  });

  it('asks for the project when the entity has several, and offers its types', async () => {
    const api = createApi();
    api.getSummary.mockResolvedValue({
      ...summary,
      projects: [
        project,
        { ...project, id: 38, identifier: 'payment-web', name: 'Payment Web' },
      ],
    });
    api.getFilterOptions.mockImplementation(async (_entity, { project: of }) =>
      of === 'payment-web'
        ? { ...options, types: [{ id: 7, name: 'Bug' }] }
        : options,
    );
    await render(api, {
      annotations: { 'openproject.org/project': 'payment-api,payment-web' },
    });
    const dialog = await openDialog();
    await userEvent.type(dialog.getByLabelText(/Subject/), 'Pay later');
    expect(dialog.getByRole('button', { name: 'Create' })).toBeDisabled();

    await choose(
      dialog.getByRole('button', { name: /Project/ }),
      'Payment Web',
    );
    await waitFor(() =>
      expect(dialog.getByRole('button', { name: 'Create' })).toBeEnabled(),
    );
    await userEvent.click(dialog.getByRole('button', { name: 'Create' }));

    await waitFor(() =>
      expect(api.createWorkPackage.mock.calls[0]?.[1]).toMatchObject({
        project: 'payment-web',
        type: 'Bug',
      }),
    );
  });

  it('keeps what was typed when OpenProject refuses it', async () => {
    const api = createApi();
    api.createWorkPackage.mockRejectedValue(
      failure(400, 'InputError', 'Due date must be after the start date'),
    );
    await render(api);
    const dialog = await openDialog();
    await userEvent.type(dialog.getByLabelText(/Subject/), 'Pay later');
    const submit = dialog.getByRole('button', { name: 'Create' });
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);

    expect(
      await dialog.findByText('Due date must be after the start date'),
    ).toBeVisible();
    expect(dialog.getByText('The work package was not created')).toBeVisible();
    expect(dialog.getByLabelText(/Subject/)).toHaveValue('Pay later');
    expect(api.listWorkPackages).toHaveBeenCalledTimes(1);
  });

  it.each([
    [unconfirmed, /did not confirm the change/],
    // From a proxy, or because the connection was lost.
    [failure(504, 'Error', '<html>'), /Check the work packages before/],
    [new TypeError('Failed to fetch'), /Check the work packages before/],
  ])('says that it may be there after %s', async (error, text) => {
    const api = createApi();
    api.createWorkPackage.mockRejectedValue(error);
    await render(api);
    const dialog = await openDialog();
    await userEvent.type(dialog.getByLabelText(/Subject/), 'Pay later');
    const submit = dialog.getByRole('button', { name: 'Create' });
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);

    expect(
      await dialog.findByText('The work package may have been created'),
    ).toBeVisible();
    expect(dialog.getByText(text)).toBeVisible();
    expect(
      dialog.queryByText('The work package was not created'),
    ).not.toBeInTheDocument();
    // The list behind the dialog is read again.
    expect(api.listWorkPackages).toHaveBeenCalledTimes(2);
  });

  it('says when nobody became accountable', async () => {
    const api = createApi();
    api.createWorkPackage.mockResolvedValue({
      id: 101,
      url: 'https://op.example.com/work_packages/101',
      responsibleSet: false,
    });
    await render(api);
    const dialog = await openDialog();
    await userEvent.type(dialog.getByLabelText(/Subject/), 'Pay later');
    const submit = dialog.getByRole('button', { name: 'Create' });
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);

    expect(await screen.findByText(/Nobody is accountable/)).toBeVisible();
  });

  it('does not say so when the user wrote it with their own account', async () => {
    const api = createApi();
    api.createWorkPackage.mockResolvedValue({
      id: 101,
      url: 'https://op.example.com/work_packages/101',
    });
    await render(api);
    const dialog = await openDialog();
    await userEvent.type(dialog.getByLabelText(/Subject/), 'Pay later');
    const submit = dialog.getByRole('button', { name: 'Create' });
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);

    expect(await screen.findByText(/#101/)).toBeVisible();
    expect(screen.queryByText(/Nobody is accountable/)).not.toBeInTheDocument();
  });
});

describe('changing a work package', () => {
  const editable = () => {
    const api = createApi();
    api.getWorkPackage.mockResolvedValue(
      detail({
        allowedStatuses: [
          { id: 7, name: 'In progress' },
          { id: 12, name: 'Closed' },
        ],
      }),
    );
    return api;
  };

  it('offers the allowed statuses and reads everything again', async () => {
    const api = editable();
    await render(api, { address: '/?wp=92' });
    const drawer = await findDrawer();

    await choose(
      await drawer.findByRole('button', { name: /Status/ }),
      'Closed',
    );

    await waitFor(() =>
      expect(api.updateStatus.mock.calls[0]?.slice(1)).toEqual([92, 'Closed']),
    );
    await waitFor(() => expect(api.getWorkPackage).toHaveBeenCalledTimes(2));
    expect(api.getActivities).toHaveBeenCalledTimes(2);
    expect(api.listWorkPackages).toHaveBeenCalledTimes(2);
  });

  it('shows why the status did not change', async () => {
    const api = editable();
    api.updateStatus.mockRejectedValue(
      failure(409, 'ConflictError', 'It was changed meanwhile'),
    );
    await render(api, { address: '/?wp=92' });
    const drawer = await findDrawer();
    const field = await drawer.findByRole('button', { name: /Status/ });

    await choose(field, 'Closed');

    expect(await drawer.findByRole('alert')).toHaveTextContent(
      'It was changed meanwhile',
    );
    expect(field).toHaveTextContent('In progress');
  });

  it('shows only the status when the bot may not change it', async () => {
    await render(createApi(), { address: '/?wp=92' });
    const drawer = await findDrawer();

    expect(await drawer.findByText('In progress')).toBeVisible();
    expect(
      drawer.queryByRole('button', { name: /Status/ }),
    ).not.toBeInTheDocument();
  });

  it('adds a comment and empties the field', async () => {
    const api = editable();
    await render(api, { address: '/?wp=92' });
    const drawer = await findDrawer();
    const field = await drawer.findByLabelText(/New comment/);
    const add = drawer.getByRole('button', { name: 'Add comment' });
    expect(add).toBeDisabled();

    await userEvent.type(field, 'Done on **test**.');
    await userEvent.click(add);

    await waitFor(() => expect(field).toHaveValue(''));
    expect(api.addComment.mock.calls[0].slice(1)).toEqual([
      92,
      'Done on **test**.',
    ]);
    await waitFor(() => expect(api.getActivities).toHaveBeenCalledTimes(2));
  });

  it('keeps a comment that could not be added', async () => {
    const api = editable();
    api.addComment.mockRejectedValue(
      failure(502, 'OpenProjectUnavailableError', 'No permission'),
    );
    await render(api, { address: '/?wp=92' });
    const drawer = await findDrawer();
    const field = await drawer.findByLabelText(/New comment/);

    await userEvent.type(field, 'Hello');
    await userEvent.click(drawer.getByRole('button', { name: 'Add comment' }));

    expect(await drawer.findByRole('alert')).toHaveTextContent('No permission');
    expect(field).toHaveValue('Hello');
  });

  it('reads everything again when a change may have been made', async () => {
    const api = editable();
    api.addComment.mockRejectedValue(unconfirmed);
    api.updateStatus.mockRejectedValue(unconfirmed);
    await render(api, { address: '/?wp=92' });
    const drawer = await findDrawer();

    const field = await drawer.findByLabelText(/New comment/);
    await userEvent.type(field, 'Hello');
    await userEvent.click(drawer.getByRole('button', { name: 'Add comment' }));
    expect(await drawer.findByRole('alert')).toHaveTextContent(
      'did not confirm the change',
    );
    expect(field).toHaveValue('Hello');
    expect(api.getWorkPackage).toHaveBeenCalledTimes(2);

    await choose(
      await drawer.findByRole('button', { name: /Status/ }),
      'Closed',
    );
    await waitFor(() => expect(drawer.getAllByRole('alert')).toHaveLength(2));
    expect(api.getWorkPackage).toHaveBeenCalledTimes(3);
  });

  it('keeps the comment and the warnings when it cannot read again', async () => {
    const api = editable();
    api.addComment.mockRejectedValue(unconfirmed);
    api.updateStatus.mockRejectedValue(unconfirmed);
    await render(api, { address: '/?wp=92' });
    const drawer = await findDrawer();
    const field = await drawer.findByLabelText(/New comment/);
    await userEvent.type(field, 'Hello');
    // Now OpenProject is gone.
    const gone = failure(502, 'OpenProjectUnavailableError', 'It is down');
    api.getWorkPackage.mockRejectedValue(gone);
    api.listWorkPackages.mockRejectedValue(gone);
    api.getActivities.mockRejectedValue(gone);

    await userEvent.click(drawer.getByRole('button', { name: 'Add comment' }));

    expect(
      await drawer.findByText('The work package could not be read'),
    ).toBeVisible();
    expect(drawer.getByLabelText(/New comment/)).toHaveValue('Hello');
    expect(drawer.getByText(/did not confirm the change/)).toBeVisible();

    await choose(drawer.getByRole('button', { name: /Status/ }), 'Closed');
    await waitFor(() =>
      expect(drawer.getAllByText(/did not confirm the change/)).toHaveLength(2),
    );
    expect(drawer.getByLabelText(/New comment/)).toHaveValue('Hello');

    // It goes away when OpenProject is back.
    api.updateStatus.mockResolvedValue({ id: 92, status: 'Closed' });
    api.getWorkPackage.mockResolvedValue(detail());
    await choose(drawer.getByRole('button', { name: /Status/ }), 'Closed');
    await waitFor(() =>
      expect(
        drawer.queryByText('The work package could not be read'),
      ).not.toBeInTheDocument(),
    );
    expect(drawer.getByLabelText(/New comment/)).toHaveValue('Hello');
  });

  it('keeps what was typed for a new one when it cannot read again', async () => {
    const api = createApi();
    api.createWorkPackage.mockRejectedValue(unconfirmed);
    await render(api);
    const dialog = await openDialog();
    await userEvent.type(dialog.getByLabelText(/Subject/), 'Pay later');
    const submit = dialog.getByRole('button', { name: 'Create' });
    await waitFor(() => expect(submit).toBeEnabled());
    api.listWorkPackages.mockRejectedValue(new Error('It is down'));

    await userEvent.click(submit);

    expect(await screen.findByText('It is down')).toBeInTheDocument();
    expect(
      dialog.getByText('The work package may have been created'),
    ).toBeVisible();
    expect(dialog.getByLabelText(/Subject/)).toHaveValue('Pay later');
  });

  it('says that it was created when the list cannot be read again', async () => {
    const api = createApi();
    await render(api);
    const dialog = await openDialog();
    await userEvent.type(dialog.getByLabelText(/Subject/), 'Pay later');
    const submit = dialog.getByRole('button', { name: 'Create' });
    await waitFor(() => expect(submit).toBeEnabled());
    api.listWorkPackages.mockRejectedValue(new Error('It is down'));

    await userEvent.click(submit);

    expect(await screen.findByText('It is down')).toBeVisible();
    expect(screen.getByText('Work package #101 was created')).toBeVisible();
  });
});
