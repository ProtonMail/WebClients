import { isRecord } from './guards';
import type { Language, LanguageCode } from './languages';
import { isLanguage, normalizeDetectedLanguage, upgradeStoredLanguage } from './languages';
import type { PersonalKey } from './storage';
import { readItem, writeItem } from './storage';

/** Only language choices are stored, never any text. */
const STORAGE_KEY: PersonalKey = 'translate:recent-languages:v1';

const QUICK_LANGUAGE_COUNT = 4;

/** Most recently used first. */
export interface RecentLanguages {
    source: Language[];
    target: Language[];
}

const EMPTY: RecentLanguages = { source: [], target: [] };

const WIDELY_USED: LanguageCode[] = ['en', 'es', 'fr', 'de'];

const unique = <T>(items: T[]): T[] => Array.from(new Set(items));

export const getSuggestedLanguages = (browserLanguages: readonly string[]): LanguageCode[] => {
    const fromBrowser = browserLanguages.flatMap((tag) => {
        const code = normalizeDetectedLanguage(tag);
        return code === undefined ? [] : [code];
    });
    return unique([...fromBrowser, ...WIDELY_USED]);
};

export const addRecentLanguage = (recent: Language[], language: Language): Language[] =>
    unique([language, ...recent]).slice(0, QUICK_LANGUAGE_COUNT);

export const getInitialQuickLanguages = (
    selected: Language | undefined,
    recent: Language[],
    suggested: Language[]
): Language[] => {
    const quick = unique([...recent, ...suggested]).slice(0, QUICK_LANGUAGE_COUNT);
    if (selected === undefined || quick.includes(selected)) {
        return quick;
    }
    return [selected, ...quick].slice(0, QUICK_LANGUAGE_COUNT);
};

/**
 * A language already shown keeps its place, so the shortcuts don't move under the pointer.
 *
 * @param recent recently used languages, most recent first, with `chosen` already added
 */
export const updateQuickLanguages = (quick: Language[], recent: Language[], chosen: Language): Language[] => {
    if (quick.includes(chosen)) {
        return quick;
    }
    if (quick.length < QUICK_LANGUAGE_COUNT) {
        return [chosen, ...quick];
    }
    const age = (language: Language) => {
        const index = recent.indexOf(language);
        return index === -1 ? Number.POSITIVE_INFINITY : index;
    };
    // The last of the oldest: with several unused suggestions, the one furthest from the start goes.
    const oldest = quick.reduce((worst, language) => (age(language) >= age(worst) ? language : worst));
    return [chosen, ...quick.filter((language) => language !== oldest)];
};

export const fillQuickLanguages = (quick: Language[], suggested: Language[]): Language[] =>
    unique([...quick, ...suggested]).slice(0, QUICK_LANGUAGE_COUNT);

const parseSide = (value: unknown): Language[] =>
    Array.isArray(value)
        ? unique(value.map(upgradeStoredLanguage).filter(isLanguage)).slice(0, QUICK_LANGUAGE_COUNT)
        : [];

/** Validates stored data entry by entry, so a stale or edited entry can't put the app in a bad state. */
export const parseRecentLanguages = (value: unknown): RecentLanguages => {
    if (!isRecord(value)) {
        return EMPTY;
    }
    return { source: parseSide(value.source), target: parseSide(value.target) };
};

export const loadRecentLanguages = (): RecentLanguages => {
    try {
        const raw = readItem(STORAGE_KEY);
        return parseRecentLanguages(raw ? JSON.parse(raw) : undefined);
    } catch {
        return EMPTY;
    }
};

export const saveRecentLanguages = (recent: RecentLanguages) => {
    writeItem(STORAGE_KEY, JSON.stringify(recent));
};
