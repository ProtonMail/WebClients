import type { SourceLanguage } from './languages';
import { AUTO_DETECT, isCustomLanguage } from './languages';

/**
 * Languages the realtime transcription model accepts, as listed in Lumo
 * (applications/lumo/src/app/util/dictationLanguages.ts).
 */
const DICTATION_LANGUAGES = new Set([
    'zh',
    'en',
    'yue',
    'ar',
    'de',
    'fr',
    'es',
    'pt',
    'id',
    'it',
    'ko',
    'ru',
    'th',
    'vi',
    'ja',
    'tr',
    'hi',
    'ms',
    'nl',
    'sv',
    'da',
    'fi',
    'pl',
    'cs',
    'fil',
    'fa',
    'el',
    'hu',
    'mk',
    'ro',
]);

/** Telling the model the language avoids it guessing the wrong script. */
export const getDictationLanguage = (source: SourceLanguage): string => {
    // A custom language has no code to give the model, which then detects it.
    if (source === AUTO_DETECT || isCustomLanguage(source)) {
        return AUTO_DETECT;
    }
    const lower = source.toLowerCase();
    if (lower === 'zh-hk' || lower === 'yue') {
        return 'yue';
    }
    const base = lower.split('-')[0] ?? lower;
    const code = base === 'tl' ? 'fil' : base;
    return DICTATION_LANGUAGES.has(code) ? code : AUTO_DETECT;
};
