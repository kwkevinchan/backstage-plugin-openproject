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

import {
  coreExtensionData,
  createExtension,
  createExtensionInput,
  createFrontendPlugin,
} from '@backstage/frontend-plugin-api';
import { createExtensionTester } from '@backstage/frontend-test-utils';
import { SearchFilterResultTypeBlueprint } from '@backstage/plugin-search-react/alpha';
import { render, screen } from '@testing-library/react';
import openProjectPlugin from './alpha';

const searchPlugin = createFrontendPlugin({
  pluginId: 'search',
  extensions: [
    createExtension({
      kind: 'page',
      attachTo: { id: 'app/routes', input: 'routes' },
      inputs: {
        resultTypes: createExtensionInput([
          SearchFilterResultTypeBlueprint.dataRefs.resultType,
        ]),
      },
      output: [coreExtensionData.reactElement],
      factory({ inputs }) {
        const values = inputs.resultTypes
          .map(
            item =>
              item.get(SearchFilterResultTypeBlueprint.dataRefs.resultType)
                .value,
          )
          .join(',');
        return [
          coreExtensionData.reactElement(
            <div data-testid="types">{values}</div>,
          ),
        ];
      },
    }),
  ],
});

describe('openProjectPlugin (alpha)', () => {
  it('registers search-filter-result-type:openproject disabled by default with value openproject and name OpenProject', () => {
    const searchPage = searchPlugin.getExtension('page:search');
    const extension = openProjectPlugin.getExtension(
      'search-filter-result-type:openproject',
    );

    const disabledTester = createExtensionTester(searchPage).add(extension);
    const { unmount } = render(disabledTester.reactElement());
    expect(screen.getByTestId('types')).toHaveTextContent('');
    unmount();

    const enabledTester = createExtensionTester(searchPage).add(
      extension.override({ disabled: false }),
    );
    render(enabledTester.reactElement());
    expect(screen.getByTestId('types')).toHaveTextContent('openproject');

    const resultType = createExtensionTester(extension).get(
      SearchFilterResultTypeBlueprint.dataRefs.resultType,
    );
    expect(resultType.value).toBe('openproject');
    expect(resultType.name).toBe('OpenProject');
    expect(resultType.icon).toBeDefined();
  });
});
