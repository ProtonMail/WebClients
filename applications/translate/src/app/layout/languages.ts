/**
 * Languages whose text can't be set in a PDF yet: Chinese, Japanese and Korean need fonts of several megabytes, and the
 * others need shaping, a writing direction the PDF code doesn't handle, or letters the bundled fonts don't have.
 * Their pages become pictures.
 */
const LANGUAGES_WITHOUT_PDF_LAYOUT = [
    'am',
    'ar',
    'bn',
    'fa',
    'gu',
    'he',
    'hi',
    'hy',
    'ja',
    'ka',
    'km',
    'kn',
    'ko',
    'ml',
    'mr',
    'my',
    'ne',
    'pa',
    'ps',
    'si',
    'ta',
    'te',
    'th',
    'ur',
    'zh-Hans',
    'zh-Hant',
];

/** A language the user named themselves, as `lib/languages.ts` writes it: `custom:Swiss German`. */
const isCustomLanguage = (target: string) => target.startsWith('custom:');

export const isSetAsPictures = (target: string) => LANGUAGES_WITHOUT_PDF_LAYOUT.includes(target);

/**
 * Whether what a language is written in is known only from a translation into it. True for a custom language:
 * "Swiss German" can be set as text, "Cantonese" can't.
 */
export const hasUnknownScript = (target: string) => isCustomLanguage(target);

/** A letter of a script the PDF code can't set: all but the three the bundled fonts have, which run left to right. */
const UNSET_LETTER = /[^\P{L}\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]/u;

export const canBeSetAsText = (text: string) => /\p{L}/u.test(text) && !UNSET_LETTER.test(text);

const count = (text: string, letters: RegExp) => text.match(letters)?.length ?? 0;

/**
 * The language text is drawn as in an image: which fonts, how dense, in which direction. For a custom language it
 * is a listed one with the same writing, chosen by what the translations are written in: its name doesn't tell.
 */
export const getDrawnLanguage = (target: string, translations: string[]) => {
    if (!isCustomLanguage(target)) {
        return target;
    }
    const text = translations.join(' ');
    const letters = count(text, /\p{L}/gu);
    const has = (script: RegExp, share: number) => letters > 0 && count(text, script) >= share * letters;
    if (has(/\p{Script=Hangul}/gu, 0.3)) {
        return 'ko';
    }
    // Japanese is written in Chinese characters too, with these between them.
    if (has(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu, 0.1)) {
        return 'ja';
    }
    if (has(/\p{Script=Han}/gu, 0.3)) {
        return 'zh-Hant';
    }
    if (has(/\p{Script=Arabic}/gu, 0.3)) {
        return 'ar';
    }
    if (has(/\p{Script=Hebrew}/gu, 0.3)) {
        return 'he';
    }
    return 'und';
};

/** A custom language has no code. */
export const getPdfLanguageTag = (target: string) => (isCustomLanguage(target) ? 'und' : target);
