import type { LanguageCode } from './languages';
import { normalizeDetectedLanguage } from './languages';
import spec from './translationSpec.json';

/** First line the model writes when asked to detect the source language, such as `<<lang:fr>>`. */
const { prefix: DETECTED_LANGUAGE_PREFIX, suffix: DETECTED_LANGUAGE_SUFFIX } = spec.detectedLanguageLine;

export interface ParsedTranslation {
    translation: string;
    detectedLanguage?: LanguageCode;
    /** True while the output may still be the start of the detected-language line, so nothing should show yet. */
    isPending: boolean;
}

/** Safe to call on every chunk with the text received so far. */
export const parseTranslationOutput = (raw: string, expectsDetectedLanguage: boolean): ParsedTranslation => {
    if (!expectsDetectedLanguage) {
        return { translation: raw, isPending: false };
    }

    const leading = raw.trimStart();

    // The prefix may arrive over several chunks.
    if (leading.length < DETECTED_LANGUAGE_PREFIX.length && DETECTED_LANGUAGE_PREFIX.startsWith(leading)) {
        return { translation: '', isPending: true };
    }

    if (!leading.startsWith(DETECTED_LANGUAGE_PREFIX)) {
        // The model skipped the line: show everything as the translation.
        return { translation: raw, isPending: false };
    }

    const suffixIndex = leading.indexOf(DETECTED_LANGUAGE_SUFFIX, DETECTED_LANGUAGE_PREFIX.length);
    if (suffixIndex === -1) {
        return { translation: '', isPending: true };
    }

    const code = leading.slice(DETECTED_LANGUAGE_PREFIX.length, suffixIndex);
    const rest = leading.slice(suffixIndex + DETECTED_LANGUAGE_SUFFIX.length).replace(/^[^\S\n]*\n/, '');

    return {
        translation: rest,
        detectedLanguage: normalizeDetectedLanguage(code),
        isPending: false,
    };
};
