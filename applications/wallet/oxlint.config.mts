import { createOxlintConfig } from '@proton/oxlint-config/createOxlintConfig';
import { allGlobs } from '@proton/oxlint-config/globs';
import { refObjectNullOverride } from '@proton/oxlint-config/react19';
import { createRestrictedImportRule } from '@proton/oxlint-config/restrictedImports';

export default createOxlintConfig({
    ignorePatterns: ['assets/sandbox.js', '**/pkg/**'],
    overrides: [
        refObjectNullOverride,
        {
            files: allGlobs,
            rules: {
                'proton/restricted-imports': createRestrictedImportRule({ rollout: ['deprecated-alert'] }),
            },
        },
        {
            files: ['**/*.test.ts'],
            rules: {
                'max-classes-per-file': 'off',
                'class-methods-use-this': 'off',
            },
        },
    ],
});
