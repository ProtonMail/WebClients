import { describe, expect, it } from 'vitest';

import { isValidReactionEmoji } from './isValidReactionEmoji';

describe('isValidReactionEmoji', () => {
    it('accepts a single native emoji', () => {
        expect(isValidReactionEmoji('👨‍👩‍👧‍👦')).toBe(true);
    });

    it('accepts a Lumo emoji token', () => {
        expect(isValidReactionEmoji('[lumo_emoji:cash]')).toBe(true);
    });

    it.each([
        ['two native emojis', '👍👍'],
        ['a Lumo emoji token with an unknown id', '[lumo_emoji:unicorn]'],
        ['a Lumo emoji token with surrounding text', ' [lumo_emoji:cash]'],
    ])('refuses %s', (_, emoji) => {
        expect(isValidReactionEmoji(emoji)).toBe(false);
    });
});
