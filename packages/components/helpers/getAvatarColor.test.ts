import { getAvatarColor } from './getAvatarColor';

describe('getAvatarColor', () => {
    it('returns a palette color for an empty string', () => {
        expect(getAvatarColor('')).toBe('#2E8378');
    });

    it('is deterministic', () => {
        expect(getAvatarColor('Alice')).toBe(getAvatarColor('Alice'));
    });

    it('hashes a single character by its code point', () => {
        // 'A' = 65, 65 % 15 = 5
        expect(getAvatarColor('A')).toBe('#764AC4');
    });

    it('hashes characters outside the basic plane as one code point', () => {
        // 😀 = 0x1F600 = 128512, 128512 % 65537 = 62975, 62975 % 15 = 5
        expect(getAvatarColor('😀')).toBe('#764AC4');
    });

    it('hashes multiple characters', () => {
        // 'A' -> 65, 'B' -> 66 + 65 * 31 = 2081, 2081 % 15 = 11
        expect(getAvatarColor('AB')).toBe('#4E7ABB');
    });
});
