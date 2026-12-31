import path from 'node:path';

import { usesOxlint } from './utilities/repo-rules/src/shared/oxlint.ts';

// Personal opt-in rules (oxlint.local.mts) must never block or autofix a commit
process.env.PROTON_OXLINT_NO_LOCAL = '1';

const quote = (files) => files.map((file) => JSON.stringify(file)).join(' ');

/**
 * @type {import('lint-staged').Configuration}
 */
export default {
    '(*.ts|*.tsx|*.js|*.mts)': (files) => {
        const oxlintFiles = files.filter((file) => usesOxlint(path.dirname(file)));
        return [
            ...(oxlintFiles.length ? [`oxlint --fix --max-warnings=0 ${quote(oxlintFiles)}`] : []),
            `oxfmt --write --no-error-on-unmatched-pattern ${quote(files)}`,
        ];
    },
    '*.scss': ['oxfmt --write --no-error-on-unmatched-pattern', 'stylelint --fix --allow-empty-input'],
    '*.css': 'oxfmt --write --no-error-on-unmatched-pattern',
    '(!(package).json|*.md|*.mdx|*.html|*.mjs|*.cjs|*.cts|*.jsx|*.yml|*.yaml|*.toml)':
        'oxfmt --write --no-error-on-unmatched-pattern',
    'package.json': [() => 'pnpm run check:constraints', 'sort-package-json'],
    'ci/bin/drive-release/drive-release': 'ci/bin/drive-release/check-binary-platform.sh',
    // Its unit tests, ~1 s; tests/.lintstagedrc runs them for the .ts files of tests/drive/tools/tests-mapping
    'ci/jobs/e2e/drive/mr/check-ephemera-run.sh': () => 'pnpm --dir tests run test:drive:tests-mapping',
};
