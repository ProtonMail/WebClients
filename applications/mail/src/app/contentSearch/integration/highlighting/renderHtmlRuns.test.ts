// @vitest-environment jsdom
// jsdom: happy-dom ranges extract nothing, so marks would come out empty
import type { Logger } from '../../utils/logger';
import { renderHtmlRuns } from './renderHtmlRuns';

const logger: Logger = {
    trace: vi.fn(),
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    log: vi.fn(),
};

const MARK = '<mark class="proton-search-highlight">';

/** the body of the marked html */
const marked = (html: string, terms: string[], setAutoScroll = false) => {
    const result = renderHtmlRuns(html, terms, setAutoScroll, logger);
    return new DOMParser().parseFromString(result, 'text/html').body.innerHTML;
};

describe('renderHtmlRuns', () => {
    it('marks the occurrences in text nodes', () => {
        expect(marked('<p>pay the invoice</p><p>invoice due</p>', ['invoice'])).toBe(
            `<p>pay the ${MARK}invoice</mark></p><p>${MARK}invoice</mark> due</p>`
        );
    });

    it('marks an occurrence across a tag in each of its text nodes', () => {
        expect(marked('<p>in<b>voi</b>ce</p>', ['invoice'])).toBe(
            `<p>${MARK}in</mark><b>${MARK}voi</mark></b>${MARK}ce</mark></p>`
        );
    });

    it('leaves a text node that an occurrence only touches unmarked', () => {
        expect(marked('<p>foo<b>bar</b></p>', ['foo'])).toBe(`<p>${MARK}foo</mark><b>bar</b></p>`);
        expect(marked('<p><b>x</b>foo</p>', ['foo'], true)).toBe(
            '<p><b>x</b><mark class="proton-search-highlight" data-auto-scroll="true">foo</mark></p>'
        );
    });

    it('ignores case but not accents', () => {
        expect(marked('<p>Invoice and invoice</p>', ['invoice'])).toBe(
            `<p>${MARK}Invoice</mark> and ${MARK}invoice</mark></p>`
        );
        expect(marked('<p>Réunion</p>', ['reunion'])).toBe('<p>Réunion</p>');
    });

    it('skips style, script and hidden nodes, and keeps the offsets after them', () => {
        const hidden =
            '<div><style>.invoice {}</style><script>invoice()</script></div>' +
            '<p style="display: none">invoice</p><span style="visibility: hidden">invoice</span>';

        expect(marked(`${hidden}<p>invoice</p>`, ['invoice'])).toBe(`${hidden}<p>${MARK}invoice</mark></p>`);
    });

    it('sets data-auto-scroll on the first mark only', () => {
        expect(marked('<p>invoice</p><p>invoice</p>', ['invoice'], true)).toBe(
            '<p><mark class="proton-search-highlight" data-auto-scroll="true">invoice</mark></p>' +
                `<p>${MARK}invoice</mark></p>`
        );
    });

    it('leaves the html unchanged without terms or occurrences', () => {
        const html = '<p>pay the invoice</p>';

        expect(renderHtmlRuns(html, [], true, logger)).toBe(html);
        expect(renderHtmlRuns(html, ['receipt'], true, logger)).toBe(html);
    });
});
