import { createOxlintConfig } from '@proton/oxlint-config/createOxlintConfig';
import { createRestrictedImportRule } from '@proton/oxlint-config/restrictedImports';

// @proton/components and the account domain UI packages depend on this package.
const domainPackages = {
    group: [
        '@proton/components',
        '@proton/components/*',
        '@proton/account-recovery',
        '@proton/account-recovery/*',
        '@proton/account-security',
        '@proton/account-security/*',
        '@proton/byoe',
        '@proton/byoe/*',
        '@proton/delegated-access',
        '@proton/delegated-access/*',
        '@proton/safety-review',
        '@proton/safety-review/*',
    ],
    message: 'Keep @proton/account free of UI that imports @proton/components; put it in its domain package instead.',
};

// Key code that several areas share, so it can't depend on any of them.
const outsideKeys = (parent: string) => ({
    group: [`${parent}/*`, `!${parent}/testing`],
    message: 'Files in keys/ must not import other account folders; put code for one area in its own folder.',
});

export default createOxlintConfig({
    ignorePatterns: [
        'testing/mockMatchMedia.ts',
        'testing/mockUseAddressKeys.ts',
        'testing/mockUseAddresses.ts',
        'testing/mockUseOrganization.ts',
        'testing/mockUseSubscription.ts',
        'testing/mockUseUser.ts',
        'testing/mockUseUserKeys.ts',
        'testing/mockUseUserSettings.ts',
    ],
    restrictedImports: { patterns: [domainPackages] },
    overrides: [
        {
            files: ['keys/*.ts'],
            rules: {
                'proton/restricted-imports': createRestrictedImportRule({
                    patterns: [domainPackages, outsideKeys('..')],
                }),
            },
        },
        {
            files: ['keys/*/*.ts'],
            rules: {
                'proton/restricted-imports': createRestrictedImportRule({
                    patterns: [domainPackages, outsideKeys('../..')],
                }),
            },
        },
    ],
});
