import { computeSHA256 } from '@protontech/crypto/subtle/hash.ts';

/**
 * Where Translate keeps what it remembers between visits: the language pair and style, recent languages and the
 * names of custom languages. These say something about the person who used them, so they belong to one account:
 *
 * - signed in, they are kept in `localStorage`, marked with a hash of the account's user ID. When another account,
 *   or nobody, opens Translate in that browser, they are removed before anything reads them;
 * - signed out, they are kept in `sessionStorage` only, and go when the tab closes.
 *
 * Four flags say nothing about who used Translate, only how its screens were left, and stay in `localStorage` for
 * everyone, across accounts: the welcome screen's and the feedback notice's "seen" flags (`onboarding.ts`,
 * `feedback.ts`), how PDF pages are arranged (`pdfArrangement.ts`) and the theme (`themePreference.ts`).
 *
 * Another tab can make another account the owner at any time: the owner is checked again before every read and write,
 * so that a tab of the first account neither reads the second's data nor writes its own into it.
 */
const OWNER_KEY = 'translate:owner:v1';
/** A new personal key must be listed here, so it is removed with the others. */
const PERSONAL_KEYS = [
    'translate:preferences:v1',
    'translate:recent-languages:v1',
    'translate:custom-languages:v1',
] as const;
export type PersonalKey = (typeof PERSONAL_KEYS)[number];

let storage: Storage | undefined;
/** The hash this tab's account owns `localStorage` under; nothing for a visitor, who uses `sessionStorage`. */
let ownerHash: string | undefined;

const hashUserId = async (userId: string) => {
    const digest = await computeSHA256(new TextEncoder().encode(`proton-translate:${userId}`));
    return digest.toHex();
};

const removePersonalData = (from: Storage) => {
    PERSONAL_KEYS.forEach((key) => from.removeItem(key));
};

/** Call once at start, before anything reads preferences: with the signed-in user's ID, or without one for a visitor. */
export const initStorage = async (userId?: string) => {
    storage = undefined;
    ownerHash = undefined;
    try {
        const local = window.localStorage;
        if (!userId) {
            // A visitor never writes to localStorage, so anything there is an account's, or from before this rule.
            removePersonalData(local);
            local.removeItem(OWNER_KEY);
            storage = window.sessionStorage;
            return;
        }
        const owner = await hashUserId(userId);
        if (local.getItem(OWNER_KEY) !== owner) {
            removePersonalData(local);
            local.setItem(OWNER_KEY, owner);
        }
        ownerHash = owner;
        storage = local;
    } catch {
        // Storage can be blocked: nothing is remembered then.
        storage = undefined;
    }
};

/** The storage to use now: none once another tab has made another account the owner. */
const getStorage = () => {
    if (storage && ownerHash !== undefined && storage.getItem(OWNER_KEY) !== ownerHash) {
        return undefined;
    }
    return storage;
};

export const readItem = (key: PersonalKey): string | null => {
    try {
        return getStorage()?.getItem(key) ?? null;
    } catch {
        return null;
    }
};

export const writeItem = (key: PersonalKey, value: string) => {
    try {
        getStorage()?.setItem(key, value);
    } catch {
        // Storage can be full or blocked (private browsing). What it keeps is optional.
    }
};
