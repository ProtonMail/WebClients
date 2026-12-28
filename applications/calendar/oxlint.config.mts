import { createOxlintConfig } from '@proton/oxlint-config/createOxlintConfig';
import { allGlobs } from '@proton/oxlint-config/globs';
import { react19Selectors } from '@proton/oxlint-config/react19';
import { refObjectNullSelectors } from '@proton/oxlint-config/refObjectNull';
import { createRestrictedImportRule } from '@proton/oxlint-config/restrictedImports';

export default createOxlintConfig({
    overrides: [
        {
            files: allGlobs,
            rules: {
                'react/exhaustive-deps': 'error',
                'proton/restricted-imports': createRestrictedImportRule({ rollout: ['deprecated-alert'] }),
                'proton/restricted-syntax': [
                    'error',
                    ...react19Selectors,
                    ...refObjectNullSelectors,
                    {
                        selector: "VariableDeclarator[id.type='ObjectPattern'][init.name=/^[A-Z_]+$/]",
                        message:
                            'Destructuring of enum-like constants is not allowed. Use CONSTANT.PROPERTY instead to maintain code readability.',
                    },
                ],
            },
        },
    ],
});
