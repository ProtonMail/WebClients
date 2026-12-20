import { getHeight, getWidth } from './quads';
import type { Line } from './quads';

export const BULLET = /^\s*[•●○◦▪■□‣·]\s*/;

// The whole number is matched, so that a price is never taken out of the middle of a longer one.
const PRICE = /\s*(?:[€$£]\s?\p{Nd}[\p{Nd}.,]*|\p{Nd}[\p{Nd}.,]*\s?[€$£])/gu;
const CODE = /^\s*([A-Za-z]{0,3}\p{Nd}+)(?![\p{L}\p{N}_])/u;
/** Chinese, Japanese and Korean say the same in far fewer characters. */
const DENSE_SCRIPT = /[぀-ヿ㐀-鿿가-힯]/;

export const normalize = (text: string) =>
    text
        .normalize('NFKD')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, '');

export const hasDenseScript = (text: string) => DENSE_SCRIPT.test(text);

const getPairs = (text: string) => Array.from({ length: Math.max(0, text.length - 1) }, (_, i) => text.slice(i, i + 2));

const isSimilar = (a: string, b: string) => {
    if (a === b) {
        return true;
    }
    const rest = getPairs(b);
    const total = rest.length + a.length - 1;
    const shared = getPairs(a).filter((pair) => {
        const at = rest.indexOf(pair);
        return at >= 0 && rest.splice(at, 1);
    }).length;
    return total > 0 && (2 * shared) / total > 0.5;
};

/**
 * True when a translation is of these lines and not of their neighbours: the first words the model copied, and a code
 * or number in front ("R8."), have to match the source.
 */
export const isTranslationOf = (translation: string, firstWords: string, source: string) => {
    const copied = normalize(firstWords).slice(0, 10);
    const codes = [translation, source].map((text) => text.match(CODE)?.[1].toLowerCase());
    return (
        isSimilar(copied, normalize(source).slice(0, copied.length)) &&
        (!codes[0] || !codes[1] || codes[0] === codes[1])
    );
};

export const keepOwnWords = (translation: string, source: string) => {
    const digits = (text: string) => text.replace(/\D/g, '');
    const prices = (source.match(PRICE) ?? []).map(digits);
    const own = translation.replace(PRICE, (price) => (prices.includes(digits(price)) ? price : '')).trim();
    const isCut =
        source.length >= 24 && own.length < 0.6 * source.length && !hasDenseScript(own) && !hasDenseScript(source);
    return isCut ? '' : own;
};

/** The model sometimes marks emphasis it sees as **bold** or *italic*. The layout sets emphasis itself. */
export const stripEmphasis = (text: string) =>
    text
        .replace(/\*\*(\S(?:.*?\S)?)\*\*/g, '$1')
        .replace(/(^|[^\p{L}\p{N}*])\*(\S(?:[^*\n]*?\S)?)\*(?![\p{L}\p{N}*])/gu, '$1$2');

/** Catches a reading that belongs to the neighbour. */
export const fitsBox = (line: Line, text: string, getLength: (text: string) => number) => {
    if (!text) {
        return true;
    }
    const boxLength = Math.max(getWidth(line.quad) / getHeight(line.quad) - 0.3, 0.2) * 1.35;
    return Math.abs(Math.log(boxLength / Math.max(getLength(text), 0.2))) < 0.6;
};
