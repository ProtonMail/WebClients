/**
 * Where words may be divided at the end of a line. Hyphenopoly has the patterns that TeX uses (and its own for German), each
 * language in a small WebAssembly file. Left out are those under the GPL (such as Czech and Hungarian) or the LaTeX licence
 * (such as Russian and Swedish), and those with unclear terms (Finnish and Romanian): words in these languages stay whole.
 * The licences of the others are in `assets/hyphenation-licenses.txt`.
 */
const PATTERNS: Record<string, () => URL> = {
    bg: () => new URL('hyphenopoly/patterns/bg.wasm', import.meta.url),
    da: () => new URL('hyphenopoly/patterns/da.wasm', import.meta.url),
    de: () => new URL('hyphenopoly/patterns/de.wasm', import.meta.url),
    el: () => new URL('hyphenopoly/patterns/el-monoton.wasm', import.meta.url),
    en: () => new URL('hyphenopoly/patterns/en-us.wasm', import.meta.url),
    'en-GB': () => new URL('hyphenopoly/patterns/en-gb.wasm', import.meta.url),
    es: () => new URL('hyphenopoly/patterns/es.wasm', import.meta.url),
    et: () => new URL('hyphenopoly/patterns/et.wasm', import.meta.url),
    fr: () => new URL('hyphenopoly/patterns/fr.wasm', import.meta.url),
    ga: () => new URL('hyphenopoly/patterns/ga.wasm', import.meta.url),
    hr: () => new URL('hyphenopoly/patterns/hr.wasm', import.meta.url),
    it: () => new URL('hyphenopoly/patterns/it.wasm', import.meta.url),
    lt: () => new URL('hyphenopoly/patterns/lt.wasm', import.meta.url),
    nb: () => new URL('hyphenopoly/patterns/nb.wasm', import.meta.url),
    nl: () => new URL('hyphenopoly/patterns/nl.wasm', import.meta.url),
    pl: () => new URL('hyphenopoly/patterns/pl.wasm', import.meta.url),
    pt: () => new URL('hyphenopoly/patterns/pt.wasm', import.meta.url),
    sk: () => new URL('hyphenopoly/patterns/sk.wasm', import.meta.url),
    sl: () => new URL('hyphenopoly/patterns/sl.wasm', import.meta.url),
    uk: () => new URL('hyphenopoly/patterns/uk.wasm', import.meta.url),
};

/** Splits a word where a line may end. A word that stays whole is returned as it is. */
export type Hyphenate = (word: string) => string[];

interface Engine extends WebAssembly.Exports {
    mem: WebAssembly.Memory;
    /** Reads a word from the start of the memory, writes it back with the given mark in it, and returns its length. */
    hyphenate: (left: number, right: number, mark: number) => number;
    /** The fewest letters the language allows before and after a break */
    lmi: WebAssembly.Global;
    rmi: WebAssembly.Global;
}

const MARK = '­';
/** The engine has room for 64 characters. */
const MAX_LENGTH = 60;
/** Shorter words save little room, and two letters on the next line look odd. */
const MIN_LENGTH = 6;
const MIN_RIGHT = 3;
/**
 * One word with the signs around it, and a short one before an apostrophe (`dell'applicazione`). Abbreviations, such as
 * `HTML` or `PDFs`, aren't words.
 */
const WORD = /^(\P{L}*(?:\p{L}+['’])?)(\p{L}\p{Ll}+)(\P{L}*)$/u;

const createHyphenate = ({ mem, hyphenate, lmi, rmi }: Engine): Hyphenate => {
    return (text) => {
        const [, before, word, after] = WORD.exec(text) ?? [];
        if (!word || word.length < MIN_LENGTH || word.length > MAX_LENGTH) {
            return [text];
        }
        const codes = new Uint16Array(mem.buffer, 0, MAX_LENGTH * 2);
        codes.set([...Array.from(word, (_, index) => word.charCodeAt(index)), 0]);
        const length = hyphenate(lmi.value, Math.max(rmi.value, MIN_RIGHT), MARK.charCodeAt(0));
        const parts = length > 0 ? String.fromCharCode(...codes.slice(0, length)).split(MARK) : [word];
        // Anything else isn't this word.
        if (parts.join('') !== word) {
            return [text];
        }
        parts[0] = before + parts[0];
        parts[parts.length - 1] += after;
        return parts;
    };
};

/** Returns nothing for languages whose words stay whole. */
export const loadHyphenate = async (
    language: string,
    load: (url: URL) => Promise<Uint8Array<ArrayBuffer>>
): Promise<Hyphenate | undefined> => {
    const getUrl = PATTERNS[language] ?? PATTERNS[language === 'no' ? 'nb' : language.split('-')[0]];
    if (!getUrl) {
        return undefined;
    }
    const { instance } = await WebAssembly.instantiate(await load(getUrl()));
    return createHyphenate(instance.exports as Engine);
};
