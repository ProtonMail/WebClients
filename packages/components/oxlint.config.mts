import { createOxlintConfig } from '@proton/oxlint-config/createOxlintConfig';
import { refObjectNullOverride } from '@proton/oxlint-config/react19';

export default createOxlintConfig({
    restrictedImports: {
        rollout: ['deprecated-alert'],
        // Replaces `import/no-internal-modules` (forbid `./index`), which oxlint's import plugin does not have.
        patterns: [
            { group: ['./index'], message: 'Import from the module directly instead of `./index`.' },
            {
                // The account domain UI packages depend on this package; apps pass their pieces in as children or props.
                group: [
                    '@proton/account-recovery',
                    '@proton/account-recovery/*',
                    '@proton/account-security',
                    '@proton/account-security/*',
                    '@proton/delegated-access',
                    '@proton/delegated-access/*',
                    '@proton/safety-review',
                    '@proton/safety-review/*',
                ],
                message: '@proton/components must not import the account domain packages.',
            },
            {
                // Both depend on this package; apps pass their pieces in as children or props.
                group: ['@proton/activation', '@proton/activation/*', '@proton/byoe', '@proton/byoe/*'],
                message: '@proton/components must not import @proton/activation or @proton/byoe.',
            },
            {
                // Depends on this package.
                group: ['@proton/calendar-settings', '@proton/calendar-settings/*'],
                message: '@proton/components must not import @proton/calendar-settings.',
            },
            {
                // Depends on this package; apps pass the drawer contacts view and modals in as props.
                group: ['@proton/contacts', '@proton/contacts/*'],
                message: '@proton/components must not import @proton/contacts.',
            },
            {
                // Depends on this package.
                group: ['@proton/file-preview', '@proton/file-preview/*'],
                message: '@proton/components must not import @proton/file-preview.',
            },
            {
                // Only Mail shows key transparency; its UI lives in the app.
                group: ['@proton/key-transparency', '@proton/key-transparency/*'],
                message: '@proton/components must not import @proton/key-transparency.',
            },
            {
                // Depends on this package.
                group: ['@proton/mail-settings', '@proton/mail-settings/*'],
                message: '@proton/components must not import @proton/mail-settings.',
            },
            {
                // Depends on this package; apps pass `TopNavbarUpsell` to `PrivateHeader` themselves.
                group: ['@proton/offers', '@proton/offers/*'],
                message: '@proton/components must not import @proton/offers.',
            },
            {
                // Depends on this package; apps pass the organization startup modal in themselves.
                group: ['@proton/organization', '@proton/organization/*'],
                message: '@proton/components must not import @proton/organization.',
            },
            {
                // Depends on this package.
                group: ['@proton/vpn', '@proton/vpn/*'],
                message: '@proton/components must not import @proton/vpn.',
            },
        ],
    },
    overrides: [
        refObjectNullOverride,
        {
            // Tests and `testing/**` only get the base restrictions, without the `./index` ban.
            files: ['**/*.test.ts', '**/*.test.tsx', '**/*.spec.ts', '**/*.spec.tsx', 'testing/**'],
            rules: { 'proton/restricted-imports': 'error' },
        },
        {
            files: ['**/*.js', '**/*.jsx', '**/*.ts', '**/*.tsx'],
            rules: {
                'react/button-has-type': 'warn',
                // `react/forbid-prop-types` is not in oxlint's react plugin, so it is dropped.
                'react/no-array-index-key': 'warn',
            },
        },
        {
            files: ['testing/**'],
            globals: {
                assert: 'readonly',
                assertType: 'readonly',
                afterAll: 'readonly',
                afterEach: 'readonly',
                aroundAll: 'readonly',
                aroundEach: 'readonly',
                beforeAll: 'readonly',
                beforeEach: 'readonly',
                chai: 'readonly',
                describe: 'readonly',
                expect: 'readonly',
                expectTypeOf: 'readonly',
                it: 'readonly',
                onTestFailed: 'readonly',
                onTestFinished: 'readonly',
                suite: 'readonly',
                test: 'readonly',
                vi: 'readonly',
                vitest: 'readonly',
            },
        },
    ],
});
