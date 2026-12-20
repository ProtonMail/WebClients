import {
    addRecentLanguage,
    fillQuickLanguages,
    getInitialQuickLanguages,
    getSuggestedLanguages,
    parseRecentLanguages,
    updateQuickLanguages,
} from './recentLanguages';

describe('getSuggestedLanguages', () => {
    it("suggests the browser's languages first, then widely used ones, without repeats", () => {
        expect(getSuggestedLanguages(['pt-BR', 'en-US', 'xx'])).toEqual(['pt-BR', 'en', 'es', 'fr', 'de']);
        expect(getSuggestedLanguages([])).toEqual(['en', 'es', 'fr', 'de']);
    });
});

describe('addRecentLanguage', () => {
    it('puts the language first and keeps the four most recent', () => {
        expect(addRecentLanguage(['fr', 'de'], 'ja')).toEqual(['ja', 'fr', 'de']);
        expect(addRecentLanguage(['fr', 'de', 'ja', 'ko'], 'it')).toEqual(['it', 'fr', 'de', 'ja']);
    });

    it('moves a language used again to the front', () => {
        expect(addRecentLanguage(['fr', 'de', 'ja'], 'ja')).toEqual(['ja', 'fr', 'de']);
    });
});

describe('getInitialQuickLanguages', () => {
    it('shows suggestions until languages have been used', () => {
        expect(getInitialQuickLanguages(undefined, [], ['en', 'es', 'fr', 'de', 'it'])).toEqual([
            'en',
            'es',
            'fr',
            'de',
        ]);
    });

    it('shows recently used languages first, then suggestions', () => {
        expect(getInitialQuickLanguages(undefined, ['ja'], ['en', 'es', 'fr', 'de'])).toEqual(['ja', 'en', 'es', 'fr']);
        expect(getInitialQuickLanguages('ja', ['ja', 'en'], ['en', 'es', 'fr', 'de'])).toEqual([
            'ja',
            'en',
            'es',
            'fr',
        ]);
    });

    it('always shows the selected language', () => {
        expect(getInitialQuickLanguages('ko', ['ja'], ['en', 'es', 'fr', 'de'])).toEqual(['ko', 'ja', 'en', 'es']);
        expect(getInitialQuickLanguages('custom:Swiss German', [], ['en', 'es', 'fr', 'de'])).toEqual([
            'custom:Swiss German',
            'en',
            'es',
            'fr',
        ]);
    });
});

describe('updateQuickLanguages', () => {
    it('keeps the shortcuts in place when the chosen language is already one of them', () => {
        const quick = ['en', 'es', 'fr', 'de'] as const;
        expect(updateQuickLanguages([...quick], ['fr'], 'fr')).toEqual(['en', 'es', 'fr', 'de']);
    });

    it('puts a new language first, in place of the last suggestion that was never used', () => {
        expect(updateQuickLanguages(['en', 'es', 'fr', 'de'], ['ja', 'es'], 'ja')).toEqual(['ja', 'en', 'es', 'fr']);
    });

    it('replaces the least recently used language once every shortcut has been used', () => {
        // Used in this order: es, then en, fr and de. A fifth language adds itself to the recent ones, which drops es.
        expect(updateQuickLanguages(['en', 'es', 'fr', 'de'], ['ja', 'de', 'fr', 'en'], 'ja')).toEqual([
            'ja',
            'en',
            'fr',
            'de',
        ]);
    });
});

describe('fillQuickLanguages', () => {
    it('tops the shortcuts up with the first suggestions that are not shown yet', () => {
        expect(fillQuickLanguages(['ja', 'en'], ['en', 'es', 'fr', 'de'])).toEqual(['ja', 'en', 'es', 'fr']);
        expect(fillQuickLanguages(['ja', 'en', 'es', 'fr'], ['de'])).toEqual(['ja', 'en', 'es', 'fr']);
    });
});

describe('parseRecentLanguages', () => {
    it('returns empty lists for missing or malformed data', () => {
        expect(parseRecentLanguages(undefined)).toEqual({ source: [], target: [] });
        expect(parseRecentLanguages('nope')).toEqual({ source: [], target: [] });
        expect(parseRecentLanguages({ source: 'fr' })).toEqual({ source: [], target: [] });
    });

    it('keeps valid languages, without repeats, and at most four', () => {
        expect(
            parseRecentLanguages({
                source: ['fr', 'xx', 'fr', 'custom:Swiss German', 'auto', 12],
                target: ['de', 'ja', 'it', 'ko', 'pl'],
            })
        ).toEqual({ source: ['fr', 'custom:Swiss German'], target: ['de', 'ja', 'it', 'ko'] });
    });
});
