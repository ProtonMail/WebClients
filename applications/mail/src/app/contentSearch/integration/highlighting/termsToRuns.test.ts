import { findTermRanges, termRangesToRuns } from './termsToRuns';

describe('findTermRanges', () => {
    it('finds every occurrence of every term, in order', () => {
        expect(findTermRanges('pay the invoice, the invoice', ['invoice', 'pay'])).toEqual([
            [0, 3],
            [8, 15],
            [21, 28],
        ]);
    });

    it('merges overlapping and touching occurrences', () => {
        expect(findTermRanges('invoices', ['invoice', 'voices'])).toEqual([[0, 8]]);
        expect(findTermRanges('foobar', ['foo', 'bar'])).toEqual([[0, 6]]);
    });

    it('ignores case but not accents', () => {
        expect(findTermRanges('Invoice and INVOICE', ['invoice'])).toEqual([
            [0, 7],
            [12, 19],
        ]);
        expect(findTermRanges('Billing@Example.com', ['billing@example.com'])).toEqual([[0, 19]]);
        expect(findTermRanges('Réunion', ['reunion'])).toEqual([]);
    });

    it('keeps offsets in the text where lowercasing would change its length', () => {
        expect(findTermRanges('İstanbul invoice', ['invoice'])).toEqual([[9, 16]]);
    });

    it('finds a term with regular expression characters literally', () => {
        expect(findTermRanges('total (a+b)* due', ['(a+b)*'])).toEqual([[6, 12]]);
        expect(findTermRanges('ab', ['a.'])).toEqual([]);
    });

    it('is accent sensitive', () => {
        expect(findTermRanges('café cafe', ['café'])).toEqual([[0, 4]]);
        expect(findTermRanges('café', ['cafe'])).toEqual([]);
    });

    it('counts offsets in UTF-16 code units, emoji included', () => {
        expect(findTermRanges('🎉 party 🎉', ['party', '🎉'])).toEqual([
            [0, 2],
            [3, 8],
            [9, 11],
        ]);
    });

    it('ignores empty and repeated terms', () => {
        expect(findTermRanges('abc', ['', 'b', 'b'])).toEqual([[1, 2]]);
    });
});

describe('termRangesToRuns', () => {
    it('cuts the text at the occurrences', () => {
        expect(
            termRangesToRuns('Your invoice for March', findTermRanges('Your invoice for March', ['invoice']))
        ).toEqual([
            { text: 'Your ', highlighted: false },
            { text: 'invoice', highlighted: true },
            { text: ' for March', highlighted: false },
        ]);
    });

    it('marks occurrences at the edges and merges overlaps', () => {
        expect(termRangesToRuns('invoices due', findTermRanges('invoices due', ['invoice', 'voices', 'due']))).toEqual([
            { text: 'invoices', highlighted: true },
            { text: ' ', highlighted: false },
            { text: 'due', highlighted: true },
        ]);
    });

    it('gives the text back unmarked without an occurrence', () => {
        expect(termRangesToRuns('Billing Team', findTermRanges('Billing Team', ['accounts']))).toEqual([
            { text: 'Billing Team', highlighted: false },
        ]);
        expect(termRangesToRuns('', findTermRanges('', ['billing']))).toEqual([]);
    });
});
