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
 * Topic of the events about projects that the webhook of OpenProject brings.
 * The backend plugin publishes them as {@link OpenProjectProjectEvent}.
 *
 * @public
 */
export const OPENPROJECT_WEBHOOK_TOPIC = 'openproject.webhook';

/**
 * A project was created or changed.
 *
 * @public
 */
export interface OpenProjectProjectEvent {
  /** Name of the OpenProject instance. */
  instance: string;
  projectId: number;
}
