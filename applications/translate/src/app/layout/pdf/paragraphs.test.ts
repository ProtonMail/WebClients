import { getLastWord, isBrokenAddress } from './paragraphs';

describe('isBrokenAddress', () => {
    it.each([
        ['See https://', 'example.com/a', true],
        ['Go to www.example.com/a/', 'b.html', true],
        ['https://example.com/?a=', '1&b=2', true],
        ['A sentence that ends/', 'here', false],
        ['Visit www.example.com', 'today.', false],
        ['https://example.com/a/', 'next line', false],
        ['x//', 'a.b', false],
        ['x///', 'a.b', true],
    ])('%s + %s: %s', (before, after, expected) => {
        expect(isBrokenAddress(before, after)).toBe(expected);
    });

    it.each([
        ['slashes', '/'.repeat(80_000)],
        ['addresses', 'www.'.repeat(20_000) + 'a'],
        ['words', 'a//b '.repeat(20_000)],
    ])('is quick on a long run of %s', (_, before) => {
        // Still timed: it is linear by construction, with no cap or step to count. It takes about 2 ms.
        const start = performance.now();
        isBrokenAddress(before, 'a.b');
        isBrokenAddress(`${before}x`, 'a.b');
        expect(performance.now() - start).toBeLessThan(100);
    });
});

describe('getLastWord', () => {
    it('is what follows the last white space', () => {
        expect(getLastWord('one two\tthree')).toBe('three');
        expect(getLastWord('one ')).toBe('');
        expect(getLastWord('one')).toBe('one');
    });
});
