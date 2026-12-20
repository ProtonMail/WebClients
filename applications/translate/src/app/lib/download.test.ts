import { getTranslatedFileName } from './download';

describe('getTranslatedFileName', () => {
    it('puts the language before the extension', () => {
        expect(getTranslatedFileName('menu.du.jour.pdf', 'en')).toBe('menu.du.jour.en.pdf');
        expect(getTranslatedFileName('photo.webp', 'pt-BR', '.png')).toBe('photo.pt-BR.png');
        expect(getTranslatedFileName('notes', 'fr')).toBe('notes.fr.txt');
    });

    it('names a custom language without the characters a file name cannot have', () => {
        expect(getTranslatedFileName('menu.pdf', 'custom:Swiss German')).toBe('menu.swiss-german.pdf');
        expect(getTranslatedFileName('menu.pdf', 'custom:(?)')).toBe('menu.translated.pdf');
    });
});
