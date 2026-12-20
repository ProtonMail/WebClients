import type { CustomLanguage } from './languages';
import { isCustomLanguage, isLanguage, isSameLanguage } from './languages';
import type { PersonalKey } from './storage';
import { readItem, writeItem } from './storage';

/** Only the names are stored, never any text. */
const STORAGE_KEY: PersonalKey = 'translate:custom-languages:v1';

const MAX_CUSTOM_LANGUAGES = 20;

export const addCustomLanguage = (list: CustomLanguage[], language: CustomLanguage): CustomLanguage[] =>
    list.some((item) => isSameLanguage(item, language)) ? list : [language, ...list].slice(0, MAX_CUSTOM_LANGUAGES);

/** Validates stored data entry by entry, so a stale or edited entry can't put the app in a bad state. */
export const parseCustomLanguages = (value: unknown): CustomLanguage[] => {
    if (!Array.isArray(value)) {
        return [];
    }
    const valid = value.filter((item): item is CustomLanguage => isLanguage(item) && isCustomLanguage(item));
    return valid
        .filter((item, index) => valid.findIndex((other) => isSameLanguage(other, item)) === index)
        .slice(0, MAX_CUSTOM_LANGUAGES);
};

export const loadCustomLanguages = (): CustomLanguage[] => {
    try {
        const raw = readItem(STORAGE_KEY);
        return parseCustomLanguages(raw ? JSON.parse(raw) : undefined);
    } catch {
        return [];
    }
};

export const saveCustomLanguages = (languages: CustomLanguage[]) => {
    writeItem(STORAGE_KEY, JSON.stringify(languages));
};
