import { splitIntoChunks } from './splitIntoChunks';

describe('splitIntoChunks', () => {
    it('keeps short text in one chunk', () => {
        expect(splitIntoChunks('short', 100)).toEqual(['short']);
        expect(splitIntoChunks('', 100)).toEqual([]);
    });

    it('cuts between paragraphs and respects the limit', () => {
        const text = ['a'.repeat(40), 'b'.repeat(40), 'c'.repeat(40)].join('\n\n');
        const chunks = splitIntoChunks(text, 50);

        expect(chunks.every((chunk) => chunk.length <= 50)).toBe(true);
        expect(chunks.join('')).toBe(text);
        expect(chunks[0]).toBe('a'.repeat(40) + '\n\n');
    });

    it('falls back to lines, then hard cuts, for long blocks', () => {
        const text = `${'x'.repeat(30)}\n${'y'.repeat(120)}`;
        const chunks = splitIntoChunks(text, 50);

        expect(chunks.every((chunk) => chunk.length <= 50)).toBe(true);
        expect(chunks.join('')).toBe(text);
    });
});
