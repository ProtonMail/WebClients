import { resolveModelId } from './model-registry';

describe('`resolveModelId`', () => {
    const bundled = '1.40.2-bundled';

    test('returns the model ID listed under `<group>@2` for the given group', () => {
        const registry = {
            control: '2026.10.1-rf',
            challenger: '2026.10.2-rf',
            'control@2': '2026.12.1-rf',
            'challenger@2': '2026.12.2-rf',
        };
        expect(resolveModelId(registry, 'control', bundled)).toBe('2026.12.1-rf');
        expect(resolveModelId(registry, 'challenger', bundled)).toBe('2026.12.2-rf');
    });

    test('ignores the `<group>` entries that released clients read', () => {
        expect(resolveModelId({ control: '2026.10.1-rf', challenger: '2026.10.2-rf' }, 'control', bundled)).toBe(
            bundled
        );
    });

    test('falls back to the bundled model ID when the registry has no entry for the group', () => {
        expect(resolveModelId({ 'control@2': '2026.12.1-rf' }, 'challenger', bundled)).toBe(bundled);
    });

    test('falls back to the bundled model ID when the registry is null', () => {
        expect(resolveModelId(null, 'control', bundled)).toBe(bundled);
    });
});
