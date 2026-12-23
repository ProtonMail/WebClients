import traditionalToSimplified from '@pinyin-pro/data/traditional';
import { pinyin } from 'pinyin-pro';

/**
 * Hanyu Pinyin for Chinese text, written as Google Translate and textbooks write it: one word per syllable group
 * ("yīnwèi", not "yīn wèi"), Western punctuation, and a capital at the start of each sentence.
 *
 * Loaded on its own, as its dictionary is large: only someone who reads Chinese text needs it.
 */

const HAN = /\p{Script=Han}/u;

/**
 * pinyin-pro's word list is in simplified characters: traditional ones are read one character at a time, which loses
 * the word ("因為" comes out as "yīn wéi"). Each traditional character has one simplified form, so the text is read
 * simplified, character for character.
 */
const toSimplified = (text: string) => Array.from(text, (char) => traditionalToSimplified[char] ?? char).join('');

const PUNCTUATION: Record<string, string> = {
    '，': ',',
    '、': ',',
    '。': '.',
    '．': '.',
    '！': '!',
    '？': '?',
    '：': ':',
    '；': ';',
    '（': '(',
    '）': ')',
    '「': '“',
    '」': '”',
    '『': '‘',
    '』': '’',
    '《': '“',
    '》': '”',
    '〈': '‘',
    '〉': '’',
    '…': '…',
    '—': '—',
    '～': '~',
};

/** Punctuation that sits against the word before it, and is followed by a space. */
const CLOSING = new Set([',', '.', '!', '?', ':', ';', ')', '”', '’', '…', '%']);
/** Punctuation that sits against the word after it, and follows a space. */
const OPENING = new Set(['(', '“', '‘']);
const SENTENCE_END = new Set(['.', '!', '?', '\n']);

/** A syllable that starts with a vowel is marked off from the one before it, as in "Xī'ān". */
const STARTS_WITH_VOWEL = /^[aāáǎàoōóǒòeēéěè]/;

const joinSyllables = (syllables: string[]) =>
    syllables
        .map((syllable, index) => (index > 0 && STARTS_WITH_VOWEL.test(syllable) ? `'${syllable}` : syllable))
        .join('');

type Token = { kind: 'word' | 'opening' | 'closing' | 'other'; text: string } | { kind: 'space'; text: string };

const getSegmenter = () =>
    typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('zh', { granularity: 'word' }) : undefined;

/** The words of the text, or each character on its own where the browser can't segment Chinese. */
const getSegments = (text: string): string[] => {
    const segmenter = getSegmenter();
    return segmenter ? Array.from(segmenter.segment(text), ({ segment }) => segment) : Array.from(text);
};

const toTokens = (text: string): Token[] => {
    const simplified = toSimplified(text);
    // Read as a whole, so a character's reading depends on the words around it ("行" in "银行" and "行走").
    // pinyin-pro gives one item per character, Latin, spaces and punctuation included, so the readings are looked up
    // by position: a Han character it has no reading for (rare ones such as "㐀") then can't shift the ones after it.
    const readings = pinyin(simplified, { type: 'all', toneSandhi: true }).map((item) => item.pinyin);
    let next = 0;

    return getSegments(simplified).map((segment): Token => {
        const chars = Array.from(segment);
        const start = next;
        next += chars.length;
        if (/^\s+$/.test(segment)) {
            return { kind: 'space', text: segment };
        }
        if (HAN.test(segment)) {
            const syllables = chars.map((char, index) => (HAN.test(char) && readings[start + index]) || char);
            return { kind: 'word', text: joinSyllables(syllables) };
        }
        const punctuation = PUNCTUATION[segment] ?? segment;
        if (CLOSING.has(punctuation)) {
            return { kind: 'closing', text: punctuation };
        }
        if (OPENING.has(punctuation)) {
            return { kind: 'opening', text: punctuation };
        }
        return { kind: /[\p{L}\p{N}]/u.test(punctuation) ? 'word' : 'other', text: punctuation };
    });
};

const needsSpace = (previous: Token | undefined, token: Token) =>
    previous !== undefined &&
    (previous.kind === 'word' || previous.kind === 'closing') &&
    (token.kind === 'word' || token.kind === 'opening');

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase('en') + text.slice(1);

export const hasChinese = (text: string) => HAN.test(text);

export const toPinyin = (text: string): string => {
    let result = '';
    let previous: Token | undefined;
    let startsSentence = true;

    for (const token of toTokens(text)) {
        if (needsSpace(previous, token)) {
            result += ' ';
        }
        if (token.kind === 'word') {
            result += startsSentence ? capitalize(token.text) : token.text;
            startsSentence = false;
        } else {
            result += token.text;
            if ([...token.text].some((char) => SENTENCE_END.has(char))) {
                startsSentence = true;
            }
        }
        previous = token;
    }
    return result;
};
