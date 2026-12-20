import { parseArrangement } from './pdfArrangement';

describe('parseArrangement', () => {
    it('keeps a known arrangement', () => {
        expect(parseArrangement('book')).toBe('book');
        expect(parseArrangement('list')).toBe('list');
    });

    it('falls back to the book for anything else', () => {
        expect(parseArrangement(null)).toBe('book');
        expect(parseArrangement('grid')).toBe('book');
        expect(parseArrangement(1)).toBe('book');
    });
});
