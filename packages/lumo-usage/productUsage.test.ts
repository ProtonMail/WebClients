import {
    TRANSLATE_API_CLIENT_TYPE,
    estimateCharacters,
    isLumoApiUsage,
    isTranslateUsage,
    toEstimatedCharacterDay,
} from './productUsage';

describe('isTranslateUsage', () => {
    it('counts calls recorded with the Translate API client type, whatever the model', () => {
        expect(isTranslateUsage({ ClientType: TRANSLATE_API_CLIENT_TYPE, Model: 'lumo-lite' })).toBe(true);
    });

    it('counts the translate models', () => {
        expect(isTranslateUsage({ ClientType: 'api', Model: 'translate' })).toBe(true);
        expect(isTranslateUsage({ ClientType: 'api', Model: 'translate-pro' })).toBe(true);
    });

    it("leaves out Lumo's own API and chat usage", () => {
        expect(isTranslateUsage({ ClientType: 'api', Model: 'lumo-max' })).toBe(false);
        expect(isTranslateUsage({ ClientType: 'frontend', Model: 'translator-x' })).toBe(false);
    });
});

describe('isLumoApiUsage', () => {
    it('counts calls to the Lumo API', () => {
        expect(isLumoApiUsage({ ClientType: 'api', Model: 'lumo-max' })).toBe(true);
    });

    it('leaves out calls to the Translate API and chat usage', () => {
        expect(isLumoApiUsage({ ClientType: TRANSLATE_API_CLIENT_TYPE, Model: 'lumo-lite' })).toBe(false);
        expect(isLumoApiUsage({ ClientType: 'api', Model: 'translate' })).toBe(false);
        expect(isLumoApiUsage({ ClientType: 'frontend', Model: 'lumo-lite' })).toBe(false);
    });
});

describe('estimateCharacters', () => {
    it('counts 3 characters a token', () => {
        expect(estimateCharacters(0)).toBe(0);
        expect(estimateCharacters(1_000)).toBe(3_000);
    });
});

describe('toEstimatedCharacterDay', () => {
    it('turns the token counts of a chart day into characters, and keeps its date and cost', () => {
        expect(
            toEstimatedCharacterDay({ date: '2026-12-01', apiUncachedInputTokens: 100, apiOutputTokens: 40, cost: 2 })
        ).toEqual({ date: '2026-12-01', apiUncachedInputTokens: 300, apiOutputTokens: 120, cost: 2 });
    });
});
