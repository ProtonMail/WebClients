import { isOneOf } from './guards';
import spec from './translationSpec.json';

/**
 * Languages offered in the picker, from the spec shared with the translation API. Codes follow the ones
 * the Google Cloud Translation API uses. Names stay in English there: they are sent to the model as-is,
 * and the picker shows `Intl.DisplayNames` in the user's locale.
 */
export const AUTO_DETECT = 'auto';

export type LanguageCode = keyof typeof spec.languages;

export const LANGUAGE_CODES = Object.keys(spec.languages) as LanguageCode[];

/** Written out for its type. It is `customLanguagePrefix` in the spec, which a test holds it to. */
const CUSTOM_PREFIX = 'custom:';

/** Kept as one string so it is stored and compared like a code. */
export type CustomLanguage = `custom:${string}`;

export type Language = LanguageCode | CustomLanguage;
export type SourceLanguage = Language | typeof AUTO_DETECT;

export const CUSTOM_LANGUAGE_MAX_LENGTH = 40;

const isLanguageCode = (value: string): value is LanguageCode => isOneOf(value, LANGUAGE_CODES);

export const isCustomLanguage = (value: string): value is CustomLanguage => value.startsWith(CUSTOM_PREFIX);

const getCustomLanguageName = (language: CustomLanguage): string => language.slice(CUSTOM_PREFIX.length);

/** Not in the interface's locale: a stored name must read the same whatever the language of the interface. */
const capitalizeWords = (name: string): string =>
    name
        .split(' ')
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');

/**
 * The name goes into the prompt, so it is kept to one short line of letters, digits and the punctuation a language
 * name can have. Each word starts with a capital, as the listed names do: "Shakespearean English".
 */
export const createCustomLanguage = (name: string): CustomLanguage | undefined => {
    const cleaned = name
        .normalize('NFC')
        // Variation selectors are marks, so the allowlist below would let a run of them through: they draw
        // nothing and can hide text in the prompt.
        .replace(/[\uFE00-\uFE0F\u{E0100}-\u{E01EF}]/gu, '')
        .replace(/[^\p{L}\p{M}\p{N} '’().,&/-]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const capitalized = capitalizeWords(cleaned).slice(0, CUSTOM_LANGUAGE_MAX_LENGTH).trim();
    return /[\p{L}\p{N}]/u.test(capitalized) ? `${CUSTOM_PREFIX}${capitalized}` : undefined;
};

/** Chinese was listed by region before it was by script: choices stored then keep their meaning. */
const FORMER_CODES = new Map<unknown, LanguageCode>([
    ['zh-CN', 'zh-Hans'],
    ['zh-TW', 'zh-Hant'],
]);

export const upgradeStoredLanguage = (value: unknown): unknown => FORMER_CODES.get(value) ?? value;

export const isLanguage = (value: unknown): value is Language => {
    if (typeof value !== 'string') {
        return false;
    }
    return isCustomLanguage(value)
        ? createCustomLanguage(getCustomLanguageName(value)) === value
        : isLanguageCode(value);
};

export const getEnglishLanguageName = (language: Language): string =>
    isCustomLanguage(language) ? getCustomLanguageName(language) : spec.languages[language];

/**
 * Regional variants are named after their language, "Portuguese (Brazil)" rather than "Brazilian Portuguese", so the
 * alphabetical list keeps them together.
 */
export const getLanguageDisplayName = (language: Language, uiLocale: string): string => {
    if (isCustomLanguage(language)) {
        return getCustomLanguageName(language);
    }
    try {
        return (
            new Intl.DisplayNames([uiLocale, 'en'], {
                type: 'language',
                languageDisplay: 'standard',
                // The short name of a region where it has one: "English (UK)".
                style: 'short',
                // Nothing, rather than the code, for a language the browser has no name for, as Chrome on Android has
                // none for Belarusian and Bosnian: the English name then, not "be".
                fallback: 'none',
            }).of(language) ?? getEnglishLanguageName(language)
        );
    } catch {
        return getEnglishLanguageName(language);
    }
};

/**
 * How a language is named in a prompt: in English so the model gets an unambiguous language, and in quotes
 * when the user typed it. Add `getCustomLanguageRule` to the prompt's rules when a quoted name is used.
 */
export const getLanguagePromptName = (language: Language): string =>
    isCustomLanguage(language) ? JSON.stringify(getCustomLanguageName(language)) : getEnglishLanguageName(language);

export const getCustomLanguageRule = (...languages: (SourceLanguage | undefined)[]): string | undefined =>
    languages.some((language) => language !== undefined && isCustomLanguage(language))
        ? spec.rules.customLanguage
        : undefined;

export const normalizeLanguageName = (name: string): string =>
    name.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Whether two choices name the same language, so that one can't be translated into the other. A custom name is
 * compared without case or accents, and with the English names of the listed languages: "german" is German.
 * Regional variants stay apart: British English can be translated into English.
 */
export const isSameLanguage = (a: Language, b: Language): boolean => {
    if (a === b) {
        return true;
    }
    if (!isCustomLanguage(a) && !isCustomLanguage(b)) {
        return false;
    }
    return normalizeLanguageName(getEnglishLanguageName(a)) === normalizeLanguageName(getEnglishLanguageName(b));
};

/** Where Chinese is written in traditional characters, for a code that names a region and no script. */
const TRADITIONAL_CHINESE = ['hant', 'tw', 'hk', 'mo'];

/** Chinese is matched to its script: `zh-TW` is traditional, and `zh` or `zh-CN` simplified. */
export const normalizeDetectedLanguage = (raw: string): LanguageCode | undefined => {
    const cleaned = raw.trim().replace(/_/g, '-');
    const exact = LANGUAGE_CODES.find((code) => code.toLowerCase() === cleaned.toLowerCase());
    if (exact) {
        return exact;
    }
    const [base, ...subtags] = cleaned.toLowerCase().split('-');
    if (base === 'zh') {
        return subtags.some((subtag) => TRADITIONAL_CHINESE.includes(subtag)) ? 'zh-Hant' : 'zh-Hans';
    }
    return LANGUAGE_CODES.find((code) => code.toLowerCase() === base);
};
