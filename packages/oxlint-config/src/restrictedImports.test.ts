import { describe, expect, it } from 'vitest';

import { collectRestrictions, createRestrictedImportRule } from './restrictedImports.ts';

describe('createRestrictedImportRule', () => {
    it('returns the rule value with every option filled in', () => {
        expect(createRestrictedImportRule({})).toEqual(['error', { rollout: [], paths: [], patterns: [] }]);
    });

    it('throws on an unknown rollout id', () => {
        // @ts-expect-error unknown id on purpose
        expect(() => createRestrictedImportRule({ rollout: ['not-an-id'] })).toThrow(
            'Unknown restricted imports rollout id: not-an-id.'
        );
    });
});

describe('collectRestrictions', () => {
    const pathNames = (filename: string, options = {}) =>
        collectRestrictions(filename, options).paths.map((path) => path.name);
    const patternGroups = (filename: string) =>
        collectRestrictions(filename, {}).patterns.map((pattern) => pattern.group[0]);

    it('adds client paths after the base ones', () => {
        const names = pathNames('/repo/applications/account/src/a.ts', {
            paths: [{ name: 'some-package' }],
        });
        expect(names.slice(-1)).toEqual(['some-package']);
        expect(names).toContain('@proton/atoms');
        expect(names).toContain('@proton/account');
    });

    it('scopes the drive fence and the silent api ban by file', () => {
        expect(patternGroups('/repo/applications/account/src/a.ts')).toContain('@proton/drive/*');
        expect(patternGroups('/repo/applications/drive/src/a.ts')).not.toContain('@proton/drive/*');
        expect(patternGroups('/repo/applications/account/src/a.ts')).not.toContain(
            '@proton/shared/lib/api/helpers/customConfig'
        );
        expect(patternGroups('/repo/applications/account/src/a.tsx')).toContain(
            '@proton/shared/lib/api/helpers/customConfig'
        );
    });

    it('keeps the drive test fakes to tests and Storybook', () => {
        const fence = '@proton/drive/public/testing/*';
        expect(patternGroups('/repo/applications/account/src/a.ts')).toContain(fence);
        expect(patternGroups('/repo/packages/drive/modals/a.tsx')).toContain(fence);
        expect(patternGroups('/repo/applications/account/src/a.test.ts')).not.toContain(fence);
        expect(patternGroups('/repo/tests/docs/poms/DocsPage.ts')).not.toContain(fence);
        expect(patternGroups('/repo/applications/storybook/src/stories/drive/a.stories.tsx')).not.toContain(fence);
    });

    it('keeps chart libraries inside @proton/charts', () => {
        expect(patternGroups('/repo/applications/lumo/src/a.tsx')).toContain('chart.js');
        expect(patternGroups('/repo/packages/charts/src/a.tsx')).not.toContain('chart.js');
    });
});
