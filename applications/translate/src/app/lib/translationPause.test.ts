import { SETTLED_PAUSE, getTranslationPause } from './translationPause';

describe('getTranslationPause', () => {
    it('waits longer for a text that is being typed', () => {
        expect(getTranslationPause('Good mornin', 'Good morning')).toBeGreaterThan(SETTLED_PAUSE);
        expect(getTranslationPause('', 'G')).toBeGreaterThan(SETTLED_PAUSE);
    });

    it('waits longer the longer the text is, up to a limit', () => {
        const short = getTranslationPause('Hell', 'Hello');
        const long = getTranslationPause('a'.repeat(999), 'a'.repeat(1000));
        const longest = getTranslationPause('a'.repeat(19_999), 'a'.repeat(20_000));

        expect(long).toBeGreaterThan(short);
        expect(longest).toBe(2000);
    });

    it('does not wait longer once a sentence has ended', () => {
        expect(getTranslationPause('How are you', 'How are you?')).toBe(SETTLED_PAUSE);
        expect(getTranslationPause('He said "no.', 'He said "no."')).toBe(SETTLED_PAUSE);
        expect(getTranslationPause('元気です', '元気です。')).toBe(SETTLED_PAUSE);
    });

    it('does not wait longer for a text that was pasted, cut or cleared', () => {
        expect(getTranslationPause('', 'A sentence that was pasted in one go')).toBe(SETTLED_PAUSE);
        expect(getTranslationPause('A sentence that was typed before it was cleared', '')).toBe(SETTLED_PAUSE);
    });

    it('does not wait longer when the text is the same: the language or the style changed', () => {
        expect(getTranslationPause('Good morning', 'Good morning')).toBe(SETTLED_PAUSE);
    });
});
