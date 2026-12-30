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

import { OpenProjectClient } from './OpenProjectClient';

const setup = (response: Response) => {
  const fetchMock = jest.fn(
    async (_url: string, _init: RequestInit) => response,
  );
  const client = new OpenProjectClient({
    baseUrl: 'https://openproject.example.com/',
    token: 'bot-token',
    fetch: fetchMock as unknown as typeof fetch,
  });
  return { client, fetchMock, url: () => new URL(fetchMock.mock.calls[0][0]) };
};

const page = { _type: 'Collection', total: 0, _embedded: { elements: [] } };

describe('OpenProjectClient', () => {
  it('sends the token as the password of the user apikey', async () => {
    const { client, fetchMock } = setup(Response.json({ id: 1 }));

    await client.getWorkPackage(1);

    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://openproject.example.com/api/v3/work_packages/1',
    );
    expect(fetchMock.mock.calls[0][1].headers).toEqual({
      accept: 'application/hal+json',
      authorization: `Basic ${btoa('apikey:bot-token')}`,
    });
  });

  it('does not use the token in place of a missing access token', () => {
    const baseUrl = 'https://openproject.example.com';
    for (const options of [{ token: 'bot-token', accessToken: '' }, {}]) {
      expect(() => new OpenProjectClient({ baseUrl, ...options })).toThrow(
        'needs a token or an accessToken',
      );
    }
  });

  it('reads the resources of a project from the workspaces path', async () => {
    const { client, url } = setup(Response.json(page));

    await client.listWorkPackages({
      workspace: 'payment-api',
      includeSubprojects: false,
      filters: [
        { field: 'status', operator: 'o' },
        { field: 'type', operator: '=', values: ['7'] },
      ],
      sortBy: [['updatedAt', 'desc']],
      offset: 2,
      pageSize: 20,
    });

    expect(url().pathname).toBe('/api/v3/workspaces/payment-api/work_packages');
    expect(Object.fromEntries(url().searchParams)).toEqual({
      filters:
        '[{"status":{"operator":"o","values":[]}},{"type":{"operator":"=","values":["7"]}}]',
      sortBy: '[["updatedAt","desc"]]',
      offset: '2',
      pageSize: '20',
      includeSubprojects: 'false',
    });
  });

  it('lists work packages of all projects without a workspace', async () => {
    const { client, url } = setup(Response.json(page));

    await client.listWorkPackages({ includeSubprojects: true, pageSize: 0 });

    expect(url().pathname).toBe('/api/v3/work_packages');
    expect(url().search).toBe('?pageSize=0&includeSubprojects=true');
  });

  it('keeps a project name inside its path segment', async () => {
    const { client, url } = setup(Response.json({ id: 1 }));

    await client.getProject('../users/me?x=');

    expect(url().pathname).toBe('/api/v3/workspaces/..%2Fusers%2Fme%3Fx%3D');
  });

  it('turns an API error into OpenProjectApiError', async () => {
    const { client } = setup(
      Response.json(
        {
          _type: 'Error',
          errorIdentifier: 'urn:openproject-org:api:v3:errors:NotFound',
          message: 'The requested resource could not be found.',
        },
        { status: 404 },
      ),
    );

    await expect(client.getWorkPackage(9)).rejects.toMatchObject({
      name: 'OpenProjectApiError',
      statusCode: 404,
      errorIdentifier: 'urn:openproject-org:api:v3:errors:NotFound',
      message:
        'OpenProject answered 404 to /work_packages/9: The requested resource could not be found.',
    });
  });

  it.each([
    [new Response('<html>', { status: 502, statusText: 'Bad Gateway' }), 502],
    [new Response(null, { status: 302, headers: { location: '/login' } }), 302],
  ])('reports an answer that is not from the API', async (response, status) => {
    const { client } = setup(response);

    await expect(client.getWorkPackage(9)).rejects.toMatchObject({
      name: 'OpenProjectApiError',
      statusCode: status,
    });
  });

  it('creates a project, with and without one above it', async () => {
    const { client, fetchMock } = setup(Response.json({ id: 1 }));
    await client.createProject({ name: 'Shop', identifier: 'shop' });

    const [address, { method, body }] = fetchMock.mock.calls[0];
    expect(`${method} ${address}`).toBe(
      'POST https://openproject.example.com/api/v3/projects',
    );
    expect(JSON.parse(String(body))).toEqual({
      name: 'Shop',
      identifier: 'shop',
      _links: {},
    });

    const second = setup(Response.json({ id: 2 }));
    await second.client.createProject({
      name: 'Shop web',
      identifier: 'shop-web',
      parentId: 1,
    });
    expect(
      JSON.parse(String(second.fetchMock.mock.calls[0][1].body)),
    ).toMatchObject({ _links: { parent: { href: '/api/v3/projects/1' } } });
  });

  it('creates and changes a work package', async () => {
    const { client, fetchMock } = setup(Response.json({ id: 1 }));
    await client.createWorkPackage(
      37,
      { subject: 'Pay later', description: '*Now*', typeId: 7 },
      { notify: false },
    );

    const [address, { method, headers, body }] = fetchMock.mock.calls[0];
    expect(`${method} ${address}`).toBe(
      'POST https://openproject.example.com/api/v3/workspaces/37/work_packages?notify=false',
    );
    expect(headers).toMatchObject({ 'content-type': 'application/json' });
    expect(JSON.parse(String(body))).toEqual({
      subject: 'Pay later',
      description: { raw: '*Now*' },
      _links: { type: { href: '/api/v3/types/7' } },
    });

    const second = setup(Response.json({ id: 1 }));
    await second.client.updateWorkPackage(
      1,
      5,
      { statusId: 12 },
      { notify: true },
    );
    expect(second.fetchMock.mock.calls[0][1].method).toBe('PATCH');
    expect(JSON.parse(String(second.fetchMock.mock.calls[0][1].body))).toEqual({
      lockVersion: 5,
      _links: { status: { href: '/api/v3/statuses/12' } },
    });
  });

  it('collects the reasons when several fields are wrong', async () => {
    const wrong = (attribute: string, message: string) => ({
      _type: 'Error',
      message,
      _embedded: { details: { attribute } },
    });
    const { client } = setup(
      Response.json(
        {
          _type: 'Error',
          errorIdentifier: 'urn:openproject-org:api:v3:errors:MultipleErrors',
          message: 'Multiple field constraints have been violated.',
          _embedded: {
            errors: [
              wrong('subject', "Subject can't be blank."),
              wrong('dueDate', 'Due date is not a valid date.'),
            ],
          },
        },
        { status: 422 },
      ),
    );

    await expect(
      client.createWorkPackage(37, { subject: '' }, { notify: true }),
    ).rejects.toMatchObject({
      statusCode: 422,
      reason: "Subject can't be blank. Due date is not a valid date.",
      attributes: ['subject', 'dueDate'],
    });
  });
});
