import { LANGUAGE_CODES } from '../lib/languages';
import { canBeSetAsText, getDrawnLanguage, getPdfLanguageTag, hasUnknownScript, isSetAsPictures } from './languages';

describe('languages of a PDF', () => {
    it('makes pictures of pages in the languages the fonts do not cover', () => {
        expect(isSetAsPictures('ja')).toBe(true);
        expect(isSetAsPictures('de')).toBe(false);
        // Not known before a sample is translated.
        expect(isSetAsPictures('custom:Cantonese')).toBe(false);
    });

    it('makes pictures in every listed language whose letters the fonts do not have, and only in those', () => {
        // Each language's name in itself shows what it is written in.
        const ownName = (code: string) => new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? '';
        const unset = LANGUAGE_CODES.filter((code) => !canBeSetAsText(ownName(code)));
        expect(LANGUAGE_CODES.filter(isSetAsPictures)).toEqual(unset);
    });

    it('knows what a listed language is written in, and not a custom one', () => {
        expect(hasUnknownScript('custom:Swiss German')).toBe(true);
        expect(hasUnknownScript('de')).toBe(false);
        expect(getPdfLanguageTag('custom:Swiss German')).toBe('und');
        expect(getPdfLanguageTag('de')).toBe('de');
    });

    it('draws a listed language as itself, whatever the translations are written in', () => {
        expect(getDrawnLanguage('de', ['早晨'])).toBe('de');
        expect(getDrawnLanguage('zh-Hans', ['早晨'])).toBe('zh-Hans');
    });

    it('draws a custom language as a listed one with the same writing', () => {
        expect(getDrawnLanguage('custom:Cantonese', ['開放時間', '學生免費入場'])).toBe('zh-Hant');
        expect(getDrawnLanguage('custom:Kansai dialect', ['おおきに', '営業時間やで'])).toBe('ja');
        expect(getDrawnLanguage('custom:Jeju', ['혼저 옵서예'])).toBe('ko');
        expect(getDrawnLanguage('custom:Egyptian Arabic', ['مواعيد العمل', 'Wi-Fi'])).toBe('ar');
        expect(getDrawnLanguage('custom:Yiddish', ['שלום עליכם'])).toBe('he');
        expect(getDrawnLanguage('custom:Swiss German', ['Öffnigsziite'])).toBe('und');
        expect(getDrawnLanguage('custom:Swiss German', [])).toBe('und');
    });

    it('sets as text what is in Latin, Greek or Cyrillic letters', () => {
        expect(canBeSetAsText('Grüezi mitenand, 3 Öpfel!')).toBe(true);
        expect(canBeSetAsText('Καλημέρα')).toBe(true);
        expect(canBeSetAsText('Добрий день')).toBe(true);
    });

    it('does not set as text what has other letters, or none', () => {
        expect(canBeSetAsText('早晨')).toBe(false);
        expect(canBeSetAsText('Hello مرحبا')).toBe(false);
        expect(canBeSetAsText('नमस्ते')).toBe(false);
        expect(canBeSetAsText('12.5 %')).toBe(false);
        expect(canBeSetAsText('')).toBe(false);
    });
});
