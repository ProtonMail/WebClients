import { getSafeFileName } from './fileName';

describe('getSafeFileName', () => {
    it('keeps an ordinary name', () => {
        expect(getSafeFileName('notes.fr.txt')).toBe('notes.fr.txt');
        expect(getSafeFileName('Café menu (2).pdf')).toBe('Café menu (2).pdf');
    });

    it('turns folder separators into one name', () => {
        expect(getSafeFileName('../../notes.txt')).toBe('.._.._notes.txt');
        expect(getSafeFileName('..\\evil.docx')).toBe('.._evil.docx');
        expect(getSafeFileName('/etc/passwd')).toBe('_etc_passwd');
    });

    it('removes controls and direction characters', () => {
        expect(getSafeFileName('invoice\u202Etxt.exe')).toBe('invoicetxt.exe');
        expect(getSafeFileName('a\u0000b\nc.txt')).toBe('abc.txt');
    });

    it('never gives an empty name or one made of dots', () => {
        expect(getSafeFileName('..')).toBe('_');
        expect(getSafeFileName('.')).toBe('_');
        expect(getSafeFileName('')).toBe('file');
        expect(getSafeFileName('\u202E')).toBe('file');
    });
});
