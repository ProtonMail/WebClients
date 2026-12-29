import { describe, expect, it } from 'vitest';

import { brandNameSelectors } from './brandNames.ts';
import { all, base, createOxlintConfig } from './createOxlintConfig.ts';
import { allGlobs } from './globs.ts';

describe('createOxlintConfig', () => {
    it('extends the all preset by default and copies the fields extends drops', () => {
        const config = createOxlintConfig();

        expect(config.extends).toEqual([all]);
        expect(config.env).toEqual({ builtin: true, browser: true });
        expect(config.settings).toEqual({ polyfills: ['es:all', 'ResizeObserver'] });
        expect(config.ignorePatterns).toEqual(base.ignorePatterns);
        expect(config.overrides).toEqual([]);
    });

    it('extends the base preset, which has no React, jsx-a11y or UI rules', () => {
        const config = createOxlintConfig({ preset: 'base' });

        expect(config.extends).toEqual([base]);
        expect(config.env).toEqual({ builtin: true, browser: true });
        expect(config.settings).toEqual({ polyfills: ['es:all', 'ResizeObserver'] });
        expect(base.plugins).toEqual(['typescript', 'import']);
        expect(base.rules).toEqual({
            'custom-rules/no-package-self-import': 'error',
            'custom-rules/no-payment-id-literals': 'error',
            'compat/compat': 'error',
        });
        expect(all.plugins).toEqual(['typescript', 'import', 'react', 'jsx-a11y']);
        expect(all.rules).toMatchObject({ 'react/rules-of-hooks': 'error', 'custom-rules/validate-ttag': 'error' });
        expect(all.overrides).toBe(base.overrides);
    });

    it('appends workspace ignore patterns to the shared ones', () => {
        const config = createOxlintConfig({ ignorePatterns: ['testing/vitest/**'] });

        expect(config.ignorePatterns).toEqual([...(base.ignorePatterns ?? []), 'testing/vitest/**']);
        expect(config.ignorePatterns).toContain('**/public/assets/**');
    });

    it('puts the restricted imports rule first, then the workspace overrides', () => {
        const workspaceOverride = { files: ['testing/vitest/**'], rules: { 'no-console': 'off' as const } };

        const config = createOxlintConfig({
            restrictedImports: { paths: [{ name: 'some-package' }] },
            overrides: [workspaceOverride],
        });

        expect(config.overrides).toEqual([
            {
                files: allGlobs,
                rules: {
                    'proton/restricted-imports': [
                        'error',
                        { rollout: [], paths: [{ name: 'some-package' }], patterns: [] },
                    ],
                },
            },
            workspaceOverride,
        ]);
    });

    it('adds the brand name selectors to workspace overrides of proton/restricted-syntax', () => {
        const own = { selector: 'Identifier', message: 'No identifiers' };
        const config = createOxlintConfig({
            overrides: [
                { files: allGlobs, rules: { 'proton/restricted-syntax': ['error', own] } },
                { files: allGlobs, rules: { 'proton/restricted-syntax': ['error', ...brandNameSelectors, own] } },
                { files: allGlobs, rules: { 'proton/restricted-syntax': 'off' } },
            ],
        });

        expect(config.overrides?.map((override) => override.rules?.['proton/restricted-syntax'])).toEqual([
            ['error', ...brandNameSelectors, own],
            ['error', ...brandNameSelectors, own],
            'off',
        ]);
    });
});
