import { isOneOf, isRecord } from './guards';
import type { Language, LanguageCode, SourceLanguage } from './languages';
import { AUTO_DETECT, isLanguage, isSameLanguage, normalizeDetectedLanguage, upgradeStoredLanguage } from './languages';
import type { PersonalKey } from './storage';
import { readItem, writeItem } from './storage';
import type { Formality, TranslationStyle, TranslationType } from './translationStyle';
import { DEFAULT_STYLE, FORMALITIES, TRANSLATION_TYPES } from './translationStyle';

/** Only option values are stored: the context hint and any text the user types are never written to storage. */
const STORAGE_KEY: PersonalKey = 'translate:preferences:v1';

export interface Preferences {
    source: SourceLanguage;
    target: Language;
    style: Omit<TranslationStyle, 'context'>;
    /** Documents are translated carefully: the model reasons first (see `DocumentSettings`) */
    isCareful: boolean;
}

const getDefaultTarget = (): LanguageCode => {
    const browser = typeof navigator !== 'undefined' ? navigator.language : 'en';
    return normalizeDetectedLanguage(browser) ?? 'en';
};

export const getDefaultPreferences = (): Preferences => {
    const { context, ...style } = DEFAULT_STYLE;
    return {
        source: AUTO_DETECT,
        target: getDefaultTarget(),
        style,
        isCareful: false,
    };
};

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
    isOneOf(value, allowed) ? value : fallback;

/** Validates stored data field by field, so a stale or edited entry can't put the app in a bad state. */
export const parsePreferences = (value: unknown): Preferences => {
    const defaults = getDefaultPreferences();
    if (!isRecord(value)) {
        return defaults;
    }
    const style = isRecord(value.style) ? value.style : undefined;

    const storedSource = upgradeStoredLanguage(value.source);
    const storedTarget = upgradeStoredLanguage(value.target);
    const source = storedSource === AUTO_DETECT || isLanguage(storedSource) ? storedSource : defaults.source;
    const target = isLanguage(storedTarget) ? storedTarget : defaults.target;

    return {
        // A language is never translated into itself: the source is detected instead.
        source: source !== AUTO_DETECT && isSameLanguage(source, target) ? AUTO_DETECT : source,
        target,
        style: {
            type: oneOf<TranslationType>(style?.type, TRANSLATION_TYPES, defaults.style.type),
            formality: oneOf<Formality>(style?.formality, FORMALITIES, defaults.style.formality),
            // Not saved (see `savePreferences`): a value stored by an earlier version is not read back either.
            speaker: defaults.style.speaker,
            addressee: defaults.style.addressee,
        },
        isCareful: value.isCareful === true,
    };
};

export const loadPreferences = (): Preferences => {
    try {
        const raw = readItem(STORAGE_KEY);
        return parsePreferences(raw ? JSON.parse(raw) : undefined);
    } catch {
        return getDefaultPreferences();
    }
};

/**
 * The speaker's and the reader's gender are not saved, like the context hint: they describe people, and come back
 * to "unknown" on the next visit.
 */
export const savePreferences = ({ source, target, style, isCareful }: Preferences) => {
    const { type, formality } = style;
    writeItem(STORAGE_KEY, JSON.stringify({ source, target, style: { type, formality }, isCareful }));
};
