import { createOxlintConfig } from '@proton/oxlint-config/createOxlintConfig';
import {
    createExtraneousDependenciesRule,
    extraneousDependenciesDevDependencies,
} from '@proton/oxlint-config/extraneousDependencies';
import { refObjectNullOverride } from '@proton/oxlint-config/react19';

export default createOxlintConfig({
    restrictedImports: { rollout: ['deprecated-alert'] },
    overrides: [
        refObjectNullOverride,
        {
            files: ['vitest.*.ts'],
            rules: {
                'proton/no-extraneous-dependencies': createExtraneousDependenciesRule({
                    devDependencies: [...extraneousDependenciesDevDependencies, '**/vitest.*.ts'],
                }),
            },
        },
    ],
});
