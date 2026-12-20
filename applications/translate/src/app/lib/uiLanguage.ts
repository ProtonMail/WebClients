import { localeCode } from '@proton/shared/lib/i18n';
import { getLangAttribute } from '@proton/shared/lib/i18n/helper';

import type { LanguageCode } from './languages';
import { normalizeDetectedLanguage } from './languages';

/** Read when called, since the locale is only known once the app has loaded it. */
export const getUiLanguage = (): LanguageCode => normalizeDetectedLanguage(localeCode) ?? 'en';

/**
 * BCP 47 tag of the locale the app is shown in, to name languages and sort their names. Not the browser's locale,
 * which can differ from the one the app has loaded: the names would then be in another language than the page.
 */
export const getUiLocale = (): string => getLangAttribute(localeCode);
