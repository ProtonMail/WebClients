import type { HighlightField } from '@proton/encrypted-search/models/esFunctions';

import type { ResultHighlights } from '../../search/highlights';
import type { Logger } from '../../utils/logger';
import { renderHtmlRuns } from './renderHtmlRuns';
import { type HighlightedMetadata, renderTextRuns, runsText } from './renderTextRuns';
import { findTermRanges, termRangesToRuns } from './termsToRuns';

const plain = (text: string): HighlightedMetadata => {
    return { numOccurrences: 0, resultJSX: <span>{text}</span> };
};

/**
 * `text` of `field` highlighted with what the search matched in the message, `highlights`. The worker's runs are used
 * where `text` is the text as indexed; elsewhere its terms are found in `text`, which gives runs for it (see
 * `termsToRuns` for why). The runs are rendered as plain text here, as HTML by `highlightHtml`.
 *
 * The body is the snippet the worker made of the stripped body, whatever `text` is (the list hands the raw HTML in v2).
 * The subject shows the worker's runs when they are of the same text, else its terms are marked in `text` (the
 * conversation's subject, a message's decrypted subject). Addresses are shown as contact names or emails the worker
 * never saw: their terms are marked in `text`.
 */
export const highlightText = (
    highlights: ResultHighlights | undefined,
    field: HighlightField,
    text: string,
    isBold?: boolean
): HighlightedMetadata => {
    switch (field) {
        case 'subject':
            if (!highlights) {
                return plain(text);
            }
            if (highlights.subject && runsText(highlights.subject) === text) {
                return renderTextRuns(highlights.subject, isBold);
            }
            return renderTextRuns(termRangesToRuns(text, findTermRanges(text, highlights.terms.subject)), isBold);
        case 'body':
            if (!highlights?.bodySnippet) {
                // past the preload, or the worker failed: the row shows no snippet rather than raw HTML
                return { numOccurrences: 0, resultJSX: <span /> };
            }
            return {
                ...renderTextRuns(highlights.bodySnippet.text, isBold),
                numOccurrences: highlights.bodySnippet.matchCount,
            };
        case 'address':
            if (!highlights) {
                return plain(text);
            }
            return renderTextRuns(termRangesToRuns(text, findTermRanges(text, highlights.terms.addresses)), isBold);
        case 'oneTimeCode':
            return plain(text);
    }
};

/** The open message's `html` with the terms the search matched in its body found in it and marked. */
export const highlightHtml = (
    highlights: ResultHighlights | undefined,
    html: string,
    setAutoScroll: boolean,
    logger: Logger
): string => {
    const terms = highlights?.terms.body ?? [];
    if (terms.length === 0) {
        return html;
    }
    return renderHtmlRuns(html, terms, setAutoScroll, logger);
};
