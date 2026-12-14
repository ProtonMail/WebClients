import type { Highlight } from '@proton/proton-foundation-search';

import type { ESBaseMessage } from '../../../models/encryptedSearch';
import { cutAtSpans, toSnippet } from '../../search/highlightedText';
import { toResultHighlights } from './mailHighlights';

const bytes = (text: string) => {
    return new TextEncoder().encode(text).length;
};

/** the byte span of the `occurrence`th `word` in `text` */
const spanOf = (text: string, word: string, occurrence = 0) => {
    let index = -1;
    for (let i = 0; i <= occurrence; i++) {
        index = text.indexOf(word, index + 1);
    }
    const start = bytes(text.slice(0, index));
    return { start, end: start + bytes(word) };
};

const metadata = (overrides: Partial<ESBaseMessage> = {}) => {
    return {
        ID: 'm1',
        Subject: 'Invoice for March',
        Sender: { Address: 'billing@example.com', Name: 'Billing Team' },
        ToList: [
            { Address: 'me@proton.me', Name: 'Me' },
            { Address: 'other@proton.me', Name: 'Other Person' },
        ],
        CCList: [],
        BCCList: [{ Address: 'hidden@proton.me', Name: '' }],
        ...overrides,
    } as unknown as ESBaseMessage;
};

describe('cutAtSpans', () => {
    it('cuts at UTF-8 byte offsets, with accents and emoji before the match', () => {
        const text = 'Café 🎉 réunion demain';

        expect(cutAtSpans(text, [spanOf(text, 'réunion')])).toEqual([
            { text: 'Café 🎉 ', highlighted: false },
            { text: 'réunion', highlighted: true },
            { text: ' demain', highlighted: false },
        ]);
    });

    it('joins overlapping spans and keeps them in order', () => {
        const text = 'abc def ghi';

        expect(
            cutAtSpans(text, [
                { start: 8, end: 11 },
                { start: 0, end: 3 },
                { start: 2, end: 5 },
            ])
        ).toEqual([
            { text: 'abc d', highlighted: true },
            { text: 'ef ', highlighted: false },
            { text: 'ghi', highlighted: true },
        ]);
    });

    it('gives back the text, joined', () => {
        const text = '日本語のテキスト and more';
        const runs = cutAtSpans(text, [spanOf(text, 'テキスト'), spanOf(text, 'more')]);

        expect(
            runs
                .map((run) => {
                    return run.text;
                })
                .join('')
        ).toBe(text);
    });
});

describe('toSnippet', () => {
    it('starts a little before the first match, at a word, and collapses whitespace', () => {
        const text = 'Hello there,\n\n  this is a long introduction before the keyword appears here';
        const snippet = toSnippet(cutAtSpans(text, [spanOf(text, 'keyword')]));

        expect(snippet).toEqual([
            { text: '…before the ', highlighted: false },
            { text: 'keyword', highlighted: true },
            { text: ' appears here', highlighted: false },
        ]);
    });

    it('keeps a short lead whole', () => {
        const text = 'Short keyword';

        expect(toSnippet(cutAtSpans(text, [spanOf(text, 'keyword')]))).toEqual([
            { text: 'Short ', highlighted: false },
            { text: 'keyword', highlighted: true },
        ]);
    });

    it('is the start of the body, unmarked, without a match', () => {
        const text = '  Hello there,\n\n  nothing to see';

        expect(toSnippet(cutAtSpans(text, []))).toEqual([{ text: 'Hello there, nothing to see', highlighted: false }]);
    });

    it('cuts the start of a long body without a match at the maximum length', () => {
        const [run, ...rest] = toSnippet(cutAtSpans('word '.repeat(200), []));

        expect(rest).toEqual([]);
        expect(run.text).toHaveLength(301);
        expect(run.text.endsWith('…')).toBe(true);
    });

    it('is empty for a blank body', () => {
        expect(toSnippet(cutAtSpans(' \n ', []))).toEqual([]);
    });

    it('stops at the maximum length', () => {
        const text = `keyword ${'word '.repeat(200)}`;
        const snippet = toSnippet(cutAtSpans(text, [spanOf(text, 'keyword')]));

        const length = snippet
            .map((run) => {
                return run.text;
            })
            .join('').length;
        expect(length).toBeLessThanOrEqual(301);
        expect(snippet.at(-1)?.text.endsWith('…')).toBe(true);
    });
});

interface FakeMatch {
    attribute: string;
    valueIndex: number;
    span?: { start: number; end: number };
}

/** `Highlight`s as `ResultSet.highlight` returns them, from plain matches, each with its span, to check they're freed */
const highlightsOf = (matches: FakeMatch[]) => {
    return matches.map(({ attribute, valueIndex, span }) => {
        const fakeSpan = span ? { ...span, free: vi.fn() } : undefined;
        return {
            attribute: () => {
                return attribute;
            },
            valueIndex: () => {
                return valueIndex;
            },
            span: () => {
                return fakeSpan;
            },
            free: vi.fn(),
            fakeSpan,
        };
    }) as unknown as (Highlight & { free: ReturnType<typeof vi.fn>; fakeSpan?: { free: ReturnType<typeof vi.fn> } })[];
};

describe('toResultHighlights', () => {
    it('frees every highlight and span it reads', () => {
        const highlights = highlightsOf([
            { attribute: 'subject', valueIndex: 0, span: { start: 0, end: 7 } },
            { attribute: 'to', valueIndex: 3 },
        ]);

        toResultHighlights({ metadata: metadata(), body: '' }, highlights);

        for (const highlight of highlights) {
            expect(highlight.free).toHaveBeenCalledTimes(1);
            if (highlight.fakeSpan) {
                expect(highlight.fakeSpan.free).toHaveBeenCalledTimes(1);
            }
        }
    });

    it('cuts the subject, snippets the body with its match count, and lists the matched terms', () => {
        const body = 'Please pay the invoice. The invoice is due.';
        const highlights = toResultHighlights(
            { metadata: metadata(), body },
            highlightsOf([
                { attribute: 'subject', valueIndex: 0, span: spanOf('Invoice for March', 'Invoice') },
                { attribute: 'body', valueIndex: 0, span: spanOf(body, 'invoice') },
                { attribute: 'body', valueIndex: 0, span: spanOf(body, 'invoice', 1) },
                // the sender's name
                { attribute: 'from', valueIndex: 2, span: { start: 0, end: 7 } },
                // the second recipient's email tag
                { attribute: 'to', valueIndex: 3 },
            ])
        );

        expect(highlights.subject).toEqual([
            { text: 'Invoice', highlighted: true },
            { text: ' for March', highlighted: false },
        ]);
        expect(highlights.bodySnippet?.matchCount).toBe(2);
        expect(highlights.bodySnippet?.text[1]).toEqual({ text: 'invoice', highlighted: true });
        expect(highlights.terms).toEqual({
            subject: ['Invoice'],
            body: ['invoice'],
            addresses: ['Billing', 'other@proton.me'],
        });
    });

    it('lists the distinct matched text per field', () => {
        const body = 'Invoice attached. INVOICE total. Invoices.';
        const highlights = toResultHighlights(
            { metadata: metadata(), body },
            highlightsOf([
                { attribute: 'body', valueIndex: 0, span: spanOf(body, 'Invoice') },
                { attribute: 'body', valueIndex: 0, span: spanOf(body, 'INVOICE') },
                { attribute: 'body', valueIndex: 0, span: spanOf(body, 'Invoices') },
                { attribute: 'body', valueIndex: 0, span: spanOf(body, 'Invoice') },
                // the hidden recipient's email text, and the same email again as a tag
                { attribute: 'bcc', valueIndex: 1, span: { start: 0, end: 6 } },
                { attribute: 'bcc', valueIndex: 0, span: { start: 0, end: 6 } },
            ])
        );

        expect(highlights.terms).toEqual({
            subject: [],
            body: ['Invoice', 'INVOICE', 'Invoices'],
            addresses: ['hidden'],
        });
    });

    it('maps an address match to its recipient by value index, a tag match covering the whole value', () => {
        const highlights = toResultHighlights(
            { metadata: metadata(), body: '' },
            highlightsOf([
                // the first recipient's display name
                { attribute: 'to', valueIndex: 2, span: { start: 0, end: 2 } },
                // the second recipient's email tag
                { attribute: 'to', valueIndex: 3 },
                // past the last recipient
                { attribute: 'to', valueIndex: 6 },
            ])
        );

        expect(highlights.terms.addresses).toEqual(['Me', 'other@proton.me']);
    });

    it('leaves out the subject without matches, and snippets the start of the body with no match count', () => {
        expect(toResultHighlights({ metadata: metadata(), body: 'nothing' }, highlightsOf([]))).toEqual({
            bodySnippet: { text: [{ text: 'nothing', highlighted: false }], matchCount: 0 },
            terms: { subject: [], body: [], addresses: [] },
        });
    });

    it('leaves out the body snippet of an empty body', () => {
        expect(toResultHighlights({ metadata: metadata(), body: '' }, highlightsOf([]))).toEqual({
            terms: { subject: [], body: [], addresses: [] },
        });
    });

    it('ignores matches in fields it does not highlight', () => {
        expect(
            toResultHighlights(
                { metadata: metadata(), body: '' },
                highlightsOf([
                    { attribute: 'labelId', valueIndex: 0 },
                    { attribute: 'attachment', valueIndex: 0, span: { start: 0, end: 3 } },
                ])
            )
        ).toEqual({ terms: { subject: [], body: [], addresses: [] } });
    });
});
