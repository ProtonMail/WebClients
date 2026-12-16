import type { Highlight } from '@proton/proton-foundation-search';
import type { Recipient } from '@proton/shared/lib/interfaces/Address';

import type { ESBaseMessage } from '../../../models/encryptedSearch';
import { VALUES_PER_ADDRESS, getIndexedAddressTexts } from '../../indexation/worker/MailDelegate';
import type { ResultHighlights } from '../highlights';
import { cutAtSpans, toSnippet } from './highlightedText';

const ADDRESS_ATTRIBUTES = ['from', 'to', 'cc', 'bcc'] as const;
type AddressAttribute = (typeof ADDRESS_ATTRIBUTES)[number];

/** A highlight read out of wasm memory. `span` is in UTF-8 bytes, end exclusive, absent for a non-text match. */
interface Match {
    attribute: string;
    valueIndex: number;
    span?: { start: number; end: number };
}

/** The texts of a message as they were indexed, which the matches point into. */
export interface IndexedTexts {
    metadata: ESBaseMessage;
    /** `MailDelegate.stageBody`'s text, empty when the message has no body */
    body: string;
}

/** Reads `highlights` into plain objects, and frees them. */
const readMatches = (highlights: Highlight[]): Match[] => {
    return highlights.map((highlight) => {
        try {
            const span = highlight.span();
            const match: Match = { attribute: highlight.attribute(), valueIndex: highlight.valueIndex() };
            if (span) {
                match.span = { start: span.start, end: span.end };
                span.free();
            }
            return match;
        } finally {
            highlight.free();
        }
    });
};

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();

const spansOf = (matches: Match[], attribute: string) => {
    return matches.flatMap((match) => {
        return match.attribute === attribute && match.valueIndex === 0 && match.span ? [match.span] : [];
    });
};

const recipientsOf = (metadata: ESBaseMessage, attribute: AddressAttribute): Recipient[] => {
    switch (attribute) {
        case 'from':
            return metadata.Sender ? [metadata.Sender] : [];
        case 'to':
            return metadata.ToList ?? [];
        case 'cc':
            return metadata.CCList ?? [];
        case 'bcc':
            return metadata.BCCList ?? [];
    }
};

const isAddressAttribute = (attribute: string): attribute is AddressAttribute => {
    return (ADDRESS_ATTRIBUTES as readonly string[]).includes(attribute);
};

/** The text a match covers: its span of the value, or the whole value for a match without one (a tag). */
const matchedText = (value: string, span: Match['span']) => {
    if (!span) {
        return value;
    }
    return utf8Decoder.decode(utf8Encoder.encode(value).subarray(span.start, span.end));
};

/** The distinct text the sender and recipient matches cover. */
const addressTermsOf = (metadata: ESBaseMessage, matches: Match[]) => {
    const terms = new Set<string>();
    for (const { attribute, valueIndex, span } of matches) {
        if (!isAddressAttribute(attribute)) {
            continue;
        }
        const recipient = recipientsOf(metadata, attribute)[Math.floor(valueIndex / VALUES_PER_ADDRESS)];
        if (!recipient) {
            continue;
        }
        const term = matchedText(getIndexedAddressTexts(recipient)[valueIndex % VALUES_PER_ADDRESS], span);
        if (term) {
            terms.add(term);
        }
    }
    return [...terms];
};

const termsOf = (text: string, spans: Match['span'][]) => {
    return [
        ...new Set(
            spans.map((span) => {
                return matchedText(text, span);
            })
        ),
    ];
};

const fromMatches = ({ metadata, body }: IndexedTexts, matches: Match[]): ResultHighlights => {
    const subjectSpans = spansOf(matches, 'subject');
    const bodySpans = spansOf(matches, 'body');
    const highlights: ResultHighlights = {
        terms: {
            subject: termsOf(metadata.Subject, subjectSpans),
            body: termsOf(body, bodySpans),
            addresses: addressTermsOf(metadata, matches),
        },
    };
    if (subjectSpans.length) {
        highlights.subject = cutAtSpans(metadata.Subject, subjectSpans);
    }
    const runs = cutAtSpans(body, bodySpans);
    const snippet = toSnippet(runs);
    if (snippet.length) {
        highlights.bodySnippet = {
            text: snippet,
            matchCount: runs.reduce((count, { highlighted }) => {
                return highlighted ? count + 1 : count;
            }, 0),
        };
    }
    return highlights;
};

/**
 * What a message highlights, from the highlights `ResultSet.highlight` found in its document. Frees `highlights`.
 * `texts` are the indexed texts the document was rebuilt from, which the highlights point into.
 */
export const toResultHighlights = (texts: IndexedTexts, highlights: Highlight[]): ResultHighlights => {
    return fromMatches(texts, readMatches(highlights));
};
