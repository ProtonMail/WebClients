import {
    TRANSLATE_API_CLIENT_TYPE,
    getTranslatedCharacters,
    priceTranslateUsage,
    isLumoApiUsage,
    isTranslateUsage,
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

describe('getTranslatedCharacters', () => {
    const base = { ClientType: 'api_translate', Model: 'lumo-translate', OutputTokens: 0, Calls: 1, CostMicros: null };

    it('reads the characters billed from the input tokens', () => {
        expect(getTranslatedCharacters({ ...base, InputTokens: 4_200, CachedInputTokens: 0 })).toBe(4_200);
        expect(getTranslatedCharacters({ ...base, InputTokens: 4_200 })).toBe(4_200);
    });
});

describe('priceTranslateUsage', () => {
    const translateEntry = {
        ClientType: 'api_translate',
        Model: 'lumo-translate',
        InputTokens: 2_000_000,
        OutputTokens: 0,
        Calls: 1,
    };

    it("keeps the ledger's cost", () => {
        expect(priceTranslateUsage({ ...translateEntry, CostMicros: 7 }).CostMicros).toBe(7);
    });

    it('prices the characters at the published rate when the ledger has no cost', () => {
        // 2M characters at 5 credits per 1M is 10 credits, 10M micro-credits
        expect(priceTranslateUsage({ ...translateEntry, CostMicros: null }).CostMicros).toBe(10_000_000);
    });
});
