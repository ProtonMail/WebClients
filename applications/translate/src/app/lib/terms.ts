const WORD = /[\p{L}\p{N}](?:[\p{L}\p{N}'’-]*[\p{L}\p{N}])?/gu;
/** What ends a phrase: a term doesn't run across punctuation. */
const BREAK = /[.,;:!?()[\]{}"“”„«»‹›…–—/|•·*]+/;
const MAX_WORDS = 4;
/** Phrases kept, at most: enough for a long document, short enough for one request */
const MAX_PHRASES = 80;

/**
 * Words that begin or end no term, in the languages documents come in most. A phrase like "of the" recurs everywhere
 * and means nothing.
 */
const SMALL_WORDS = new Set(
    (
        'a an the of and or to in on at by for with from as is are was were be been this that these those it its not no ' +
        'le la les l un une des du de d et ou à au aux en dans par pour sur avec ce cet cette ces est sont qui que ne pas ' +
        'der die das den dem des ein eine einer eines einem und oder zu zum zur im in am an auf mit von für ist sind nicht ' +
        'el los las una unos unas del y o con por para es son que no ' +
        'il lo gli i di da e che non è al alla ' +
        'een het van en op met voor is zijn niet'
    ).split(' ')
);

const isSmall = (word: string) => SMALL_WORDS.has(word.toLowerCase());
const hasLetter = (word: string) => /\p{L}/u.test(word);
const isAcronym = (word: string) => /^\p{Lu}[\p{Lu}\p{N}]{1,7}$/u.test(word);
const isCapitalized = (word: string) => /^\p{Lu}\p{Ll}/u.test(word);

interface Seen {
    texts: Set<number>;
    count: number;
    forms: Map<string, number>;
    words: number;
    /** It is in a sentence, not at its start: capitals there say it is a name. */
    isInside: boolean;
}

export const findRecurringPhrases = (texts: string[], max = MAX_PHRASES) => {
    const seen = new Map<string, Seen>();
    texts.forEach((text, index) => {
        for (const segment of text.split(BREAK)) {
            const words = segment.match(WORD) ?? [];
            for (let start = 0; start < words.length; start++) {
                for (let length = 1; length <= MAX_WORDS && start + length <= words.length; length++) {
                    const phrase = words.slice(start, start + length);
                    if (isSmall(phrase[0]) || isSmall(phrase[phrase.length - 1]) || !phrase.some(hasLetter)) {
                        continue;
                    }
                    const form = phrase.join(' ');
                    const key = form.toLowerCase();
                    const entry = seen.get(key) ?? {
                        texts: new Set(),
                        count: 0,
                        forms: new Map(),
                        words: length,
                        isInside: false,
                    };
                    entry.texts.add(index);
                    entry.count++;
                    entry.forms.set(form, (entry.forms.get(form) ?? 0) + 1);
                    entry.isInside ||= start > 0;
                    seen.set(key, entry);
                }
            }
        }
    });

    const kept = [...seen].filter(([key, { texts: found, words, forms, isInside }]) => {
        if (found.size < 2) {
            return false;
        }
        if (words > 1) {
            return key.split(' ').some((word) => word.length >= 4);
        }
        // A single word is a term when it is written as a name or an acronym.
        const form = [...forms].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
        return isAcronym(form) || (isCapitalized(form) && isInside);
    });
    // A phrase that only comes as part of a longer one adds nothing. Each longer phrase lists the shorter ones in it
    // (at most nine, for four words) with how often it comes: a lookup each, where comparing every pair took minutes
    // for a long document of repeated paragraphs.
    const inLonger = new Map<string, number>();
    for (const [key, { words, count }] of kept) {
        if (words < 2) {
            continue;
        }
        const parts = key.split(' ');
        for (let start = 0; start < parts.length; start++) {
            for (let end = start + 1; end <= parts.length; end++) {
                if (end - start < parts.length) {
                    const inner = parts.slice(start, end).join(' ');
                    inLonger.set(inner, Math.max(inLonger.get(inner) ?? 0, count));
                }
            }
        }
    }
    const telling = kept.filter(([key, { count }]) => (inLonger.get(key) ?? 0) < count);
    return telling
        .sort(([, a], [, b]) => b.texts.size * b.words - a.texts.size * a.words)
        .slice(0, max)
        .map(([, { forms }]) => [...forms].reduce((a, b) => (b[1] > a[1] ? b : a))[0]);
};

export const pickTerms = (terms: Record<string, string>, texts: string[]) => {
    const all = texts.join('\n').toLowerCase();
    return Object.fromEntries(Object.entries(terms).filter(([term]) => all.includes(term.toLowerCase())));
};
