/** A message to highlight, as the search worker gets it from the main thread. */
export interface HighlightRequest {
    id: string;
    /** The message's `Time`. */
    time: number;
}

/** A field's text cut at the matches, in order: joined, the runs give the field's text back. */
export type HighlightedText = { text: string; highlighted: boolean }[];

/** What a search highlights of one of its results, in the list as in the open message. */
export interface ResultHighlights {
    /** The whole subject, cut at every match. */
    subject?: HighlightedText;
    /**
     * The body text from a little before its first match, trimmed at word boundaries, up to a length the row
     * truncates, and how many matches the whole body has. Without a match, the start of the body, unmarked, with a
     * count of 0, as v1 shows it. Absent only for an empty body.
     */
    bodySnippet?: { text: HighlightedText; matchCount: number };
    /**
     * The distinct text the matches cover, typo-tolerant matches included, by field: so a word that only matched in
     * the subject (`subject:invoice`) isn't marked in the body. Views mark their own text with these (an open
     * message's HTML, a contact's name shown for an address).
     */
    terms: { subject: string[]; body: string[]; addresses: string[] };
}

export type HighlightOutcome =
    | { id: string; kind: 'highlighted'; highlights: ResultHighlights }
    /** The search kept no entry for this message, e.g. it came in through a live update. */
    | { id: string; kind: 'no-entry' }
    /** The message isn't in the message cache, so there's nothing to highlight. */
    | { id: string; kind: 'not-in-cache' };
