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

import type { ReactNode } from 'react';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configApiRef } from '@backstage/core-plugin-api';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import {
  MockConfigApi,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import { createApi } from './__testUtils__/render';
import { type OpenProjectApi, openProjectApiRef } from './api';
import { OverviewCard } from './components/OverviewCard';
import { VersionsCard } from './components/VersionsCard';
import { WorkPackagesContent } from './components/WorkPackagesContent';
import { entityContentRouteRef } from './routes';

const BACKEND = 'http://localhost:7007';
const NOT_CONNECTED = { status: 'not_connected' } as const;
const CONNECTED = { status: 'connected', accountName: 'Dana Miller' } as const;

const render = (api: ReturnType<typeof createApi>, cards: ReactNode) =>
  renderInTestApp(
    <TestApiProvider
      apis={[
        [openProjectApiRef, api],
        [
          configApiRef,
          new MockConfigApi({
            openproject: { identity: 'user', write: { enabled: true } },
          }),
        ],
      ]}
    >
      <EntityProvider
        entity={{
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'payment-api',
            annotations: { 'openproject.org/project': 'payment-api' },
          },
        }}
      >
        {cards}
      </EntityProvider>
    </TestApiProvider>,
    { mountedRoutes: { '/openproject': entityContentRouteRef } },
  );

const openPopup = () => {
  const popup = { closed: false, close: jest.fn(), location: { href: '' } };
  jest.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
  return popup;
};
const post = (data: object, origin = BACKEND) =>
  act(async () => {
    window.dispatchEvent(new MessageEvent('message', { data, origin }));
  });
const prompts = () => screen.queryAllByTestId('openproject-connect');

describe('with the account of the user', () => {
  let api: ReturnType<typeof createApi> &
    Pick<OpenProjectApi, 'onAuthorizationLost'>;

  beforeEach(() => {
    api = createApi();
  });
  afterEach(() => jest.restoreAllMocks());

  it('connects all cards with one popup', async () => {
    await render(
      api,
      <>
        <OverviewCard />
        <VersionsCard />
      </>,
    );
    await waitFor(() => expect(prompts()).toHaveLength(2));
    expect(api.getSummary).not.toHaveBeenCalled();

    const popup = openPopup();
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Connect' })[0],
    );
    expect(popup.location.href).toBe('https://op.example.com/oauth/authorize');

    api.getUserAuthStatus.mockResolvedValue(CONNECTED);
    const done = { type: 'openproject-auth', status: 'connected' };
    await post(done, 'https://evil.example.com');
    expect(prompts()).toHaveLength(2);

    await post(done);
    await waitFor(() => expect(prompts()).toHaveLength(0));
    expect(api.getSummary).toHaveBeenCalledTimes(1);
  });

  it('says why it failed', async () => {
    await render(api, <OverviewCard />);
    openPopup();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Connect' }),
    );

    await post({ type: 'openproject-auth', status: 'failed', code: 'denied' });

    expect(
      screen.getByText('OpenProject did not authorize Backstage.'),
    ).toBeInTheDocument();
  });

  it('asks for the status when no message can come', async () => {
    await render(api, <OverviewCard />);
    const popup = openPopup();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Connect' }),
    );
    const calls = api.getUserAuthStatus.mock.calls.length;

    popup.closed = true;
    await waitFor(() =>
      expect(api.getUserAuthStatus).toHaveBeenCalledTimes(calls + 1),
    );
    expect(prompts()).toHaveLength(1);

    api.getUserAuthStatus.mockResolvedValue(CONNECTED);
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(prompts()).toHaveLength(0));
  });

  it('leaves the page when the popup is blocked', async () => {
    await render(api, <OverviewCard />);
    jest.spyOn(window, 'open').mockReturnValue(null);
    // jsdom cannot go to another page.
    api.startUserAuth.mockRejectedValueOnce(new Error('stop'));

    await userEvent.click(
      await screen.findByRole('button', { name: 'Connect' }),
    );

    const { pathname, search, hash } = window.location;
    expect(api.startUserAuth).toHaveBeenCalledWith(pathname + search + hash);
  });

  it('keeps what was typed when the authorization expires', async () => {
    // Also with a refresh token, when the backend still says `connected`.
    api.getUserAuthStatus.mockResolvedValue(CONNECTED);
    await render(
      api,
      <>
        <OverviewCard />
        <WorkPackagesContent />
      </>,
    );
    await userEvent.click(
      await screen.findByRole('link', { name: /Add the refund endpoint/ }),
    );
    const comment = await screen.findByLabelText(/New comment/);
    await userEvent.type(comment, 'my text');

    // Several requests of the page fail at once.
    const asked = api.getUserAuthStatus.mock.calls.length;
    await act(async () => {
      api.onAuthorizationLost!('authorization_expired');
      api.onAuthorizationLost!('authorization_expired');
    });
    expect(api.getUserAuthStatus).toHaveBeenCalledTimes(asked);
    expect(screen.getAllByRole('button', { name: 'Reconnect' })).toHaveLength(
      2,
    );
    expect(comment).toHaveValue('my text');

    const reads = api.listWorkPackages.mock.calls.length;
    openPopup();
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Reconnect' })[0],
    );
    await post({ type: 'openproject-auth', status: 'connected' });

    await waitFor(() => expect(prompts()).toHaveLength(0));
    expect(comment).toHaveValue('my text');
    expect(api.listWorkPackages).toHaveBeenCalledTimes(reads + 1);
  });

  it('disconnects', async () => {
    api.getUserAuthStatus.mockResolvedValue(CONNECTED);
    await render(api, <WorkPackagesContent />);
    const button = await screen.findByRole('button', { name: 'Disconnect' });
    expect(button.parentElement).toHaveTextContent('Dana Miller');

    api.getUserAuthStatus.mockResolvedValue(NOT_CONNECTED);
    await userEvent.click(button);

    expect(api.disconnectUser).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(prompts()).toHaveLength(1));
  });
});
