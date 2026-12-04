import { describe, expect, it } from 'vitest';

import { isValidMessageString } from '../isValidMessageString';
import {
    LUMO_EMOJI_IDS,
    getLumoEmojiSrc,
    getLumoEmojiStillSrc,
    getLumoEmojiToken,
    parseLumoEmojiToken,
    splitTextIntoLumoEmojiSegments,
} from './lumoEmojis';

describe('splitTextIntoLumoEmojiSegments', () => {
    it('splits a token out of the surrounding text', () => {
        expect(splitTextIntoLumoEmojiSegments('ok [lumo_emoji:this-is-fine] then')).toEqual([
            { type: 'text', text: 'ok ' },
            { type: 'lumoEmoji', id: 'this-is-fine' },
            { type: 'text', text: ' then' },
        ]);
    });

    it('splits two adjacent tokens without an empty text segment between them', () => {
        expect(splitTextIntoLumoEmojiSegments('[lumo_emoji:cash][lumo_emoji:rocket]')).toEqual([
            { type: 'lumoEmoji', id: 'cash' },
            { type: 'lumoEmoji', id: 'rocket' },
        ]);
    });

    it('keeps a token with an unknown id inside the text', () => {
        expect(splitTextIntoLumoEmojiSegments('a [lumo_emoji:unicorn] b')).toEqual([
            { type: 'text', text: 'a [lumo_emoji:unicorn] b' },
        ]);
    });

    it('keeps a token that names an Object prototype key inside the text', () => {
        expect(splitTextIntoLumoEmojiSegments('[lumo_emoji:constructor] [lumo_emoji:toString]')).toEqual([
            { type: 'text', text: '[lumo_emoji:constructor] [lumo_emoji:toString]' },
        ]);
    });

    it('finds only the complete token when typed text opens another one right before it', () => {
        expect(splitTextIntoLumoEmojiSegments('[lumo_emoji:rock[lumo_emoji:cash]')).toEqual([
            { type: 'text', text: '[lumo_emoji:rock' },
            { type: 'lumoEmoji', id: 'cash' },
        ]);
    });
});

describe('parseLumoEmojiToken', () => {
    it('gives the id of a token with a known id', () => {
        expect(parseLumoEmojiToken('[lumo_emoji:cash]')).toBe('cash');
    });

    it.each([
        ['an unknown id', '[lumo_emoji:unicorn]'],
        ['text before the token', 'a[lumo_emoji:cash]'],
        ['text after the token', '[lumo_emoji:cash] '],
        ['two tokens', '[lumo_emoji:cash][lumo_emoji:cash]'],
        ['an Object prototype key', '[lumo_emoji:__proto__]'],
        ['an Object prototype method', '[lumo_emoji:constructor]'],
        ['a native emoji', '👍'],
    ])('refuses %s', (_, value) => {
        expect(parseLumoEmojiToken(value)).toBeUndefined();
    });
});

describe('LUMO_EMOJI_IDS', () => {
    it('gives every Lumo emoji a token the receiver accepts, that splits and parses back into it, its own GIF and its own still PNG', () => {
        expect(LUMO_EMOJI_IDS).toContain('this-is-fine');

        for (const id of LUMO_EMOJI_IDS) {
            const token = getLumoEmojiToken(id);

            expect(isValidMessageString(token)).toBe(true);
            expect(splitTextIntoLumoEmojiSegments(token)).toEqual([{ type: 'lumoEmoji', id }]);
            expect(parseLumoEmojiToken(token)).toBe(id);
            expect(getLumoEmojiSrc(id)).toContain(`/lumo-emojis/${id}.gif`);
            expect(getLumoEmojiStillSrc(id)).toContain(`/lumo-emojis/${id}.png`);
        }
    });
});
