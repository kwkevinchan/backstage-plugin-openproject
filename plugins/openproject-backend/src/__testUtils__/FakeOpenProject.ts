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

import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { json } from 'node:stream/consumers';

export interface FakeRequest {
  method: string;
  url: URL;
  authorization?: string;
  /** Only of a request that writes, and only JSON. */
  body?: any;
}

export const collection = (elements: object[], extra: object = {}) => ({
  _type: 'Collection',
  total: elements.length,
  count: elements.length,
  _embedded: { elements },
  _links: {},
  ...extra,
});

/** An error answer with a status other than 404. */
export class FakeError {
  constructor(readonly status: number, readonly body: object) {}
}

/** A stand-in for OpenProject that keeps the requests. */
export class FakeOpenProject {
  readonly requests: FakeRequest[] = [];
  /** Answers every request with this status when it is set. */
  failWith?: number;
  /** Requests that get no answer: the connection closes, or it stays silent. */
  noAnswer?: (request: FakeRequest) => 'close' | 'silence' | undefined;
  private server!: Server;

  constructor(
    /** Returns the answer to a request, `undefined` for a 404. */
    private readonly answer: (request: FakeRequest) => object | undefined,
  ) {}

  async start(): Promise<string> {
    this.server = createServer(async (req, res) => {
      const request: FakeRequest = {
        method: req.method!,
        url: new URL(req.url!, 'http://fake'),
        authorization: req.headers.authorization,
        ...(req.headers['content-type'] === 'application/json' && {
          body: await json(req),
        }),
      };
      this.requests.push(request);
      const missing = this.noAnswer?.(request);
      if (missing === 'close') req.socket.destroy();
      if (missing) return;
      const found = this.failWith ? undefined : this.answer(request);
      const isError = found instanceof FakeError;
      res.statusCode = this.failWith ?? (found ? 200 : 404);
      if (isError) res.statusCode = found.status;
      res.setHeader('content-type', 'application/hal+json');
      res.end(
        JSON.stringify(
          (isError ? found.body : found) ?? {
            _type: 'Error',
            message: 'secret',
          },
        ),
      );
    });
    await new Promise<void>(resolve => {
      this.server.listen(0, '127.0.0.1', resolve);
    });
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  stop() {
    this.server.close();
  }
}
