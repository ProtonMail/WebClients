/**
 * Plans: Free (no account), Registered (a free Proton account), Paid (any paid Proton plan) and API (a plan with Lumo
 * API access, whose translations draw on its Lumo API credits instead of monthly allowances).
 *
 * These limits only shape the interface. The backend must enforce the same limits, because anything
 * checked here can be bypassed.
 */
export type TranslateTier = 'free' | 'registered' | 'paid' | 'api';

export interface TierLimits {
    /** Characters accepted in one text translation. */
    maxTextLength: number;
    canTranslateDocuments: boolean;
    maxDocumentBytes: number;
    /** PDFs have their own limits: most of such a file is fonts and pictures, which are not sent anywhere. */
    maxPdfBytes: number;
    maxPdfPages: number;
    canTranslateImages: boolean;
    canUseVoice: boolean;
    /** Careful translation: the model reasons before it answers, in every mode. */
    canUseCareful: boolean;
    /** Allowances per calendar month, which the backend counts. `null`: no allowance, the API credits pay. */
    monthlyTranslations: number | null;
    monthlyImages: number | null;
    monthlyDocuments: number | null;
}

// The sizes of documents and PDFs aren't set by plan yet: Paid's apply to API plans too.
export const TIER_LIMITS: Record<TranslateTier, TierLimits> = {
    free: {
        maxTextLength: 2_000,
        canTranslateDocuments: false,
        maxDocumentBytes: 0,
        maxPdfBytes: 0,
        maxPdfPages: 0,
        canTranslateImages: false,
        canUseVoice: false,
        canUseCareful: false,
        monthlyTranslations: 15,
        monthlyImages: 0,
        monthlyDocuments: 0,
    },
    registered: {
        maxTextLength: 5_000,
        canTranslateDocuments: true,
        maxDocumentBytes: 100 * 1024,
        maxPdfBytes: 10 * 1024 * 1024,
        maxPdfPages: 20,
        canTranslateImages: true,
        canUseVoice: true,
        canUseCareful: false,
        monthlyTranslations: 50,
        monthlyImages: 3,
        monthlyDocuments: 3,
    },
    paid: {
        maxTextLength: 10_000,
        canTranslateDocuments: true,
        maxDocumentBytes: 1024 * 1024,
        maxPdfBytes: 50 * 1024 * 1024,
        maxPdfPages: 100,
        canTranslateImages: true,
        canUseVoice: true,
        canUseCareful: true,
        monthlyTranslations: 500,
        monthlyImages: 100,
        monthlyDocuments: 100,
    },
    api: {
        maxTextLength: 20_000,
        canTranslateDocuments: true,
        maxDocumentBytes: 1024 * 1024,
        maxPdfBytes: 50 * 1024 * 1024,
        maxPdfPages: 100,
        canTranslateImages: true,
        canUseVoice: true,
        canUseCareful: true,
        monthlyTranslations: null,
        monthlyImages: null,
        monthlyDocuments: null,
    },
};

/** What an upgrade leads to: a free account for a visitor, then a paid plan, then one with the Lumo API. */
export const NEXT_TIER: Record<TranslateTier, TranslateTier | undefined> = {
    free: 'registered',
    registered: 'paid',
    paid: 'api',
    api: undefined,
};
