import { RuleTester } from 'oxlint/plugins-dev';

import rule from './restrictedImports.ts';

const ruleTester = new RuleTester({ languageOptions: { parserOptions: { lang: 'ts' } } });
const tsxLanguageOptions = { parserOptions: { lang: 'tsx' as const } };

const appFile = '/repo/applications/account/src/app/Thing.ts';
const appComponentFile = '/repo/applications/account/src/app/Thing.tsx';
const driveAppFile = '/repo/applications/drive/src/app/Thing.ts';
const chartsFile = '/repo/packages/charts/src/charts/Thing.tsx';

const somePackagePath = { name: 'some-package', message: 'Use other-package instead.' };
const oldHelperPath = { name: 'old-helpers', importNames: ['oldHelper'], message: 'Use newHelper.' };
const storeTypesPattern = { group: ['**/store/store'], allowTypeImports: true, message: 'Types only.' };
const acmePattern = { group: ['@acme/lib/*', '!@acme/lib/public'], message: 'Only /public is importable.' };

const additions = [{ paths: [somePackagePath, oldHelperPath], patterns: [storeTypesPattern, acmePattern] }];

ruleTester.run('restricted-imports: matching client additions', rule, {
    valid: [
        { code: `import thing from 'some-package/thing';`, options: additions },
        { code: `import { newHelper } from 'old-helpers';`, options: additions },
        { code: `import 'old-helpers';`, options: additions },
        { code: `import { thing } from '@acme/lib/public';`, options: additions },
        { code: `import type { RootState } from '../store/store';`, options: additions },
        { code: `import { type RootState } from '../store/store';`, options: additions },
        { code: `export type { RootState } from '../store/store';`, options: additions },
    ],
    invalid: [
        {
            code: `import thing from 'some-package';`,
            options: additions,
            errors: [
                {
                    messageId: 'path',
                    data: { importSource: 'some-package', customMessage: ' Use other-package instead.' },
                },
            ],
        },
        {
            code: `export * from 'some-package';`,
            options: additions,
            errors: [{ messageId: 'path' }],
        },
        {
            code: `import { oldHelper, newHelper } from 'old-helpers';`,
            options: additions,
            errors: [
                {
                    messageId: 'importName',
                    data: { importName: 'oldHelper', importSource: 'old-helpers', customMessage: ' Use newHelper.' },
                },
            ],
        },
        {
            code: `export { oldHelper } from 'old-helpers';`,
            options: additions,
            errors: [{ messageId: 'importName' }],
        },
        {
            code: `import * as helpers from 'old-helpers';`,
            options: additions,
            errors: [
                {
                    messageId: 'everything',
                    data: { importNames: 'oldHelper', importSource: 'old-helpers', customMessage: ' Use newHelper.' },
                },
            ],
        },
        {
            code: `import thing from '@acme/lib/internal';`,
            options: additions,
            errors: [
                {
                    messageId: 'patterns',
                    data: { importSource: '@acme/lib/internal', customMessage: ' Only /public is importable.' },
                },
            ],
        },
        {
            code: `import thing from '@ACME/LIB/internal';`,
            options: additions,
            errors: [{ messageId: 'patterns' }],
        },
        {
            code: `import { store } from '../store/store';`,
            options: additions,
            errors: [{ messageId: 'patterns' }],
        },
        {
            code: `import { type RootState, store } from '../store/store';`,
            options: additions,
            errors: [{ messageId: 'patterns' }],
        },
    ],
});

const caseSensitivePattern = { group: ['**/Docs/**'], caseSensitive: true, message: 'Use public.' };
const caseSensitiveAdditions = [{ patterns: [caseSensitivePattern] }];

ruleTester.run('restricted-imports: case sensitive patterns', rule, {
    valid: [{ code: `import thing from './adapters/docs/thing';`, options: caseSensitiveAdditions }],
    invalid: [
        {
            code: `import thing from './Containers/Docs/thing';`,
            options: caseSensitiveAdditions,
            errors: [{ messageId: 'patterns' }],
        },
    ],
});

const legacyAlertImport = `import Alert from '@proton/components/components/alert/Alert';`;
const alertRollout = [{ rollout: ['deprecated-alert'] }];

ruleTester.run('restricted-imports: deprecated Alert rollout', rule, {
    valid: [
        { code: legacyAlertImport, filename: appFile },
        { code: `import { Banner } from '@proton/atoms/Banner/Banner';`, filename: appFile, options: alertRollout },
    ],
    invalid: [
        {
            code: legacyAlertImport,
            filename: appFile,
            options: alertRollout,
            errors: [
                {
                    messageId: 'path',
                    data: {
                        importSource: '@proton/components/components/alert/Alert',
                        customMessage: ' Use Banner from @proton/atoms/Banner/Banner instead.',
                    },
                },
            ],
        },
    ],
});

ruleTester.run('restricted-imports: base restrictions', rule, {
    valid: [
        { code: `import { Button } from '@proton/atoms/Button/Button';`, filename: appFile },
        { code: `import drive from '@proton/drive/sdk';`, filename: appFile },
        { code: `import { Thing } from '@proton/drive/public/thing';`, filename: appFile },
        { code: `import thing from '@proton/drive/internal/thing';`, filename: driveAppFile },
        { code: `import { createStructuredSelector } from 'reselect';`, filename: appFile },
        { code: `import { getSilentApi } from '@proton/shared/lib/api/helpers/customConfig';`, filename: appFile },
        { code: `import type { DebouncedFunc } from 'lodash';`, filename: appFile },
        { code: `import debounce from 'lodash/debounce';`, filename: appFile },
        { code: `import { Chart } from 'chart.js';`, filename: chartsFile },
        { code: `import { Bar } from 'react-chartjs-2';`, filename: chartsFile },
        { code: `import { Sparkline } from '@proton/charts/Sparkline';`, filename: appFile },
    ],
    invalid: [
        {
            code: `import { Button } from '@proton/atoms';`,
            filename: appFile,
            errors: [{ messageId: 'path' }],
        },
        {
            code: `import { Button } from '@proton/atoms/index';`,
            filename: appFile,
            errors: [{ messageId: 'path' }],
        },
        {
            code: `import styles from '@proton/styles';`,
            filename: appFile,
            errors: [{ messageId: 'path' }],
        },
        {
            code: `import drive from '@proton/drive';`,
            filename: appFile,
            errors: [{ messageId: 'path' }],
        },
        {
            code: `import drive from '@proton/drive/index';`,
            filename: appFile,
            errors: [{ messageId: 'path' }],
        },
        {
            code: `import { createSelector } from 'reselect';`,
            filename: appFile,
            errors: [
                {
                    messageId: 'importName',
                    data: {
                        importName: 'createSelector',
                        importSource: 'reselect',
                        customMessage: ' Please use createSelector from @redux/toolkit instead.',
                    },
                },
            ],
        },
        {
            code: `import { wait } from '../../../../packages/shared/lib/helpers/promise';`,
            filename: appFile,
            errors: [{ messageId: 'patterns' }],
        },
        {
            code: `import thing from '@proton/drive/internal/thing';`,
            filename: appFile,
            errors: [
                {
                    messageId: 'patterns',
                    data: {
                        importSource: '@proton/drive/internal/thing',
                        customMessage:
                            ' Only `@proton/drive/sdk` and `@proton/drive/public/*` are public and importable.',
                    },
                },
            ],
        },
        {
            code: `import { getSilentApi } from '@proton/shared/lib/api/helpers/customConfig';`,
            filename: appComponentFile,
            languageOptions: tsxLanguageOptions,
            errors: [{ messageId: 'importNameWithPattern' }],
        },
        {
            code: `import { debounce } from 'lodash';`,
            filename: appFile,
            errors: [
                {
                    messageId: 'path',
                    data: {
                        importSource: 'lodash',
                        customMessage: ' Import each lodash method from its own module, e.g. `lodash/debounce`.',
                    },
                },
            ],
        },
        ...['chart.js', 'chart.js/auto', 'chartjs-adapter-date-fns', 'react-chartjs-2', 'recharts'].map(
            (importSource) => ({
                code: `import thing from '${importSource}';`,
                filename: appFile,
                errors: [
                    {
                        messageId: 'patterns' as const,
                        data: {
                            importSource,
                            customMessage:
                                ' Draw graphs with a component from `@proton/charts`, or add the one you need there.',
                        },
                    },
                ],
            })
        ),
    ],
});

ruleTester.run('restricted-imports: barrels', rule, {
    valid: [{ code: `import { Foo } from '@proton/account/welcomeFlags';`, filename: appFile }],
    invalid: [
        {
            code: `import { Foo } from '@proton/account';`,
            filename: appFile,
            options: [{}],
            errors: [{ messageId: 'path' }],
        },
        {
            code: `import { Button } from '@proton/components';`,
            filename: appFile,
            options: [{}],
            errors: [{ messageId: 'path' }],
        },
        {
            code: `import { Button } from '@proton/components/index';`,
            filename: appFile,
            options: [{}],
            errors: [{ messageId: 'path' }],
        },
        {
            code: `import { c } from '@proton/shared';`,
            filename: appFile,
            options: [{}],
            errors: [{ messageId: 'path' }],
        },
    ],
});
