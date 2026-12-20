import { setLocales } from '@proton/shared/lib/i18n';

import { getUiLanguage, getUiLocale } from './uiLanguage';

const setLocale = (localeCode: string) => setLocales({ localeCode, languageCode: localeCode.slice(0, 2) });

describe('getUiLanguage', () => {
    afterEach(() => setLocale('en_US'));

    it('is English by default', () => {
        expect(getUiLanguage()).toBe('en');
    });

    it('follows the locale of the app, with its region when the language has one', () => {
        setLocale('de_DE');
        expect(getUiLanguage()).toBe('de');
        setLocale('pt_BR');
        expect(getUiLanguage()).toBe('pt-BR');
    });

    it('falls back to English for a locale that is not a language offered', () => {
        setLocale('kab_KAB');
        expect(getUiLanguage()).toBe('en');
    });
});

describe('getUiLocale', () => {
    afterEach(() => setLocale('en_US'));

    it('is the locale the app is shown in, as a BCP 47 tag', () => {
        expect(getUiLocale()).toBe('en-US');
        setLocale('fr_FR');
        expect(getUiLocale()).toBe('fr-FR');
    });
});
