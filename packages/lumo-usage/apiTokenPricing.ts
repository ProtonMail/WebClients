import { c, msgid } from 'ttag';

/** Lumo API model IDs that appear in usage and docs pricing tables. */
export type ApiTokenPricingModelId = 'lumo-lite' | 'lumo-max';

/** May move to the /models API response later. */
export interface ApiTokenCreditsPerMillion {
    input: number;
    output: number;
    cacheInput: number | null;
}

export const API_TOKEN_CREDITS_PER_MILLION = {
    'lumo-lite': {
        input: 0.25,
        output: 1,
        cacheInput: 0.03,
    },
    'lumo-max': {
        input: 1.5,
        output: 5,
        cacheInput: 0.3,
    },
} satisfies Record<ApiTokenPricingModelId, ApiTokenCreditsPerMillion>;

/**
 * The Translate API's price: the characters sent to translate, nothing else (no output or cached input price).
 */
export const TRANSLATE_API_CREDITS_PER_MILLION_CHARACTERS = 5;

export const API_TOKEN_PRICING_MODEL_IDS = Object.keys(API_TOKEN_CREDITS_PER_MILLION) as ApiTokenPricingModelId[];

export const getApiModelPricing = (modelId: string): ApiTokenCreditsPerMillion | undefined =>
    modelId in API_TOKEN_CREDITS_PER_MILLION
        ? API_TOKEN_CREDITS_PER_MILLION[modelId as ApiTokenPricingModelId]
        : undefined;

/** Credits have no currency: their price depends on the currency they were bought in. */
export const formatCredits = (amount: number) => {
    const credits = Number.isFinite(amount) ? amount : 0;
    const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
    const roundedCredits = Math.round(Math.abs(credits) * 100) / 100;
    if (credits !== 0 && roundedCredits === 0) {
        const formattedMinimum = numberFormat.format(0.01);
        return credits < 0
            ? c('collider_2025: Info').t`overdrawn by less than ${formattedMinimum} credits`
            : c('collider_2025: Info').t`less than ${formattedMinimum} credits`;
    }
    const formattedCredits = numberFormat.format(credits < 0 ? -roundedCredits : roundedCredits);
    return c('collider_2025: Info').ngettext(
        msgid`${formattedCredits} credit`,
        `${formattedCredits} credits`,
        roundedCredits
    );
};
