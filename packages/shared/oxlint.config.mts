import { createOxlintConfig } from '@proton/oxlint-config/createOxlintConfig';

export default createOxlintConfig({
    ignorePatterns: ['tests/**/*data.js'],
    restrictedImports: {
        patterns: [
            {
                // Depends on this package.
                group: ['@proton/theme', '@proton/theme/*'],
                message: '@proton/shared must not import @proton/theme.',
            },
            {
                // Depends on this package.
                group: ['@proton/desktop', '@proton/desktop/*'],
                message: '@proton/shared must not import @proton/desktop.',
            },
            {
                // Both depend on this package.
                group: [
                    '@proton/account',
                    '@proton/account/*',
                    '@proton/key-transparency',
                    '@proton/key-transparency/*',
                ],
                message: '@proton/shared must not import @proton/account or @proton/key-transparency.',
            },
        ],
    },
});
