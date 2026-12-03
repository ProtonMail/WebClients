import { describe, expect, it } from 'vitest';

import { sanitizeFileName } from './sanitizeFileName';

describe('sanitizeFileName', () => {
    it('keeps an ordinary name', () => {
        expect(sanitizeFileName('Quarterly report (final).pdf')).toBe('Quarterly report (final).pdf');
    });

    it('strips path separators', () => {
        expect(sanitizeFileName('../../etc/passwd')).toBe('etcpasswd');
        expect(sanitizeFileName('..\\Windows\\system.ini')).toBe('Windowssystem.ini');
    });

    it('strips control characters', () => {
        expect(sanitizeFileName('in\u0000voice\u001f.pdf\u007f')).toBe('invoice.pdf');
        expect(sanitizeFileName('line\nbreak.txt')).toBe('linebreak.txt');
    });

    it('strips leading dots so the file is not hidden', () => {
        expect(sanitizeFileName('.bashrc')).toBe('bashrc');
        expect(sanitizeFileName(' . .env')).toBe('env');
    });

    it('strips bidirectional controls so the extension cannot be spoofed', () => {
        expect(sanitizeFileName('invoice\u202Efdp.exe')).toBe('invoicefdp.exe');
        expect(sanitizeFileName('\u200Ea\u200Fb\u202Ac\u202Dd\u2066e\u2069f\u061Cg.txt')).toBe('abcdefg.txt');
    });

    it('strips C1 control characters', () => {
        expect(sanitizeFileName('in\u0080voice\u0085\u009B.pdf\u009F')).toBe('invoice.pdf');
    });

    it('strips Windows-reserved characters', () => {
        expect(sanitizeFileName('a:b*c?d"e<f>g|h.txt')).toBe('abcdefgh.txt');
    });

    it('strips trailing dots and spaces', () => {
        expect(sanitizeFileName('report.pdf. . ')).toBe('report.pdf');
        expect(sanitizeFileName('report.')).toBe('report');
    });

    it('caps the length', () => {
        expect(sanitizeFileName(`${'a'.repeat(300)}.png`)).toHaveLength(255);
    });

    it.each(['', '...', '/', '  ', '\u0000'])('falls back to "file" for %j', (name) => {
        expect(sanitizeFileName(name)).toBe('file');
    });

    it('falls back to the given name', () => {
        expect(sanitizeFileName('..', 'background.png')).toBe('background.png');
    });
});
