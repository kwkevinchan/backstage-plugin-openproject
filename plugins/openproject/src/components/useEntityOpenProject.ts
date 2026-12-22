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

import { configApiRef, useApi } from '@backstage/core-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import {
  type OpenProjectEntityRef,
  readOpenProjectEntityRef,
} from '@kwkevinchan/backstage-plugin-openproject-common';

/**
 * The entity of the page and its link to OpenProject. The link is missing
 * when the annotations are invalid; the backend then tells what is wrong.
 */
export function useEntityOpenProject() {
  const { entity } = useEntity();
  const prefix = useApi(configApiRef).getOptionalString(
    'openproject.annotationPrefix',
  );
  let link: OpenProjectEntityRef | undefined;
  try {
    link = readOpenProjectEntityRef(entity, prefix);
  } catch {
    link = undefined;
  }
  return { entity, link };
}
