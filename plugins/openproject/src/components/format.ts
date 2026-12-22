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

/** A date and time in the language and time zone of the user. */
export const formatTime = (value: string): string =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

/** `PT2H30M` as `2 h 30 min`. A day has 24 hours. */
export function formatDuration(value: string | undefined): string {
  const match = value?.match(
    /^P(?:(\d+)D)?(?:T(?:([\d.]+)H)?(?:([\d.]+)M)?(?:[\d.]+S)?)?$/,
  );
  if (!match) return '';
  const [days = 0, hours = 0, minutes = 0] = match
    .slice(1)
    .map(part => Number(part ?? 0));
  const total = Math.round((days * 24 + hours) * 60 + minutes);
  const parts = [
    total >= 60 && `${Math.floor(total / 60)} h`,
    total % 60 > 0 && `${total % 60} min`,
  ].filter(Boolean);
  return parts.join(' ') || '0 h';
}
