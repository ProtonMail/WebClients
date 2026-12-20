import { canBeBook } from './PdfBook';

describe('canBeBook', () => {
    const toPages = (...sizes: [number, number][]) => sizes.map((size) => ({ size, isFinished: false }));

    it('accepts several upright pages of one size', () => {
        expect(canBeBook(toPages([595, 842], [595, 842]))).toBe(true);
    });

    it('rejects what would look wrong turning over', () => {
        expect(canBeBook(toPages([595, 842]))).toBe(false);
        expect(canBeBook(toPages([960, 540], [960, 540]))).toBe(false);
        expect(canBeBook(toPages([595, 842], [842, 595]))).toBe(false);
    });
});
