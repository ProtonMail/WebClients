import { describe, expect, it } from 'vitest';

import { MODE_PATHS, getModeFromPath } from './routes';

describe('getModeFromPath', () => {
    it('finds the mode of each path', () => {
        expect(getModeFromPath('/')).toBe('text');
        expect(getModeFromPath('/images')).toBe('image');
        expect(getModeFromPath('/documents')).toBe('document');
    });

    it('reads a path back from the one each mode is at', () => {
        for (const mode of ['text', 'image', 'document'] as const) {
            expect(getModeFromPath(MODE_PATHS[mode])).toBe(mode);
        }
    });

    it('accepts another case and a slash at the end', () => {
        expect(getModeFromPath('/Documents/')).toBe('document');
        expect(getModeFromPath('')).toBe('text');
    });

    it('has no mode for a path the app does not know', () => {
        expect(getModeFromPath('/videos')).toBeUndefined();
        expect(getModeFromPath('/images/1')).toBeUndefined();
    });
});
