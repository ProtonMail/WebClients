/**
 * Characters that show nothing on screen but reach the model as text, so they can carry instructions the user can't
 * see. They are removed from everything that goes into a prompt and from what the model sends back before it is
 * shown or copied.
 *
 * Every default-ignorable code point (Unicode's list of what is drawn as nothing) and every control other than tab,
 * line feed and carriage return is removed, except where a script or emoji needs it, and only there:
 * - zero-width joiner and non-joiner (U+200C, U+200D), once, between two letters of a script that joins its letters
 *   (Arabic, Indic and the like), or, for the joiner, between two emoji;
 * - left-to-right, right-to-left and Arabic letter marks (U+200E, U+200F, U+061C), one at a time, and not between
 *   two letters, where they change nothing;
 * - U+FE0E and U+FE0F (text or emoji style) after an emoji or a keycap base;
 * - U+FE00 to U+FE0D after the characters that have standardized variants (mathematical symbols, Han, Myanmar,
 *   Phags-pa, Egyptian hieroglyphs), and U+E0100 to U+E01EF (ideographic variants) after an ideograph, one each;
 * - Mongolian free variation selectors after a Mongolian letter, one each;
 * - tag characters only in the three subdivision flags there are: England, Scotland and Wales.
 *
 * What is kept can still differ from text to text: a joiner here or not, a variant or not, between two visible
 * characters of the kinds that use them, and a direction mark or not next to a space, punctuation or a digit. That is
 * a few bits a word at most, in place of a character or more between any two characters before.
 */

/** Characters drawn as nothing, and controls: the candidates for removal. Text without any is returned as it is. */
const CANDIDATE = /[\p{Default_Ignorable_Code_Point}\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/u;
const ZWNJ = '\u200C';
const ZWJ = '\u200D';
const DIRECTION_MARK = /^[\u200E\u200F\u061C]$/u;
const LETTER = /^[\p{L}\p{M}]$/u;
const EMOJI_STYLE = /^[\uFE0E\uFE0F]$/u;
const STANDARDIZED_SELECTOR = /^[\uFE00-\uFE0D]$/u;
const IDEOGRAPHIC_SELECTOR = /^[\u{E0100}-\u{E01EF}]$/u;
const MONGOLIAN_SELECTOR = /^[\u180B-\u180D\u180F]$/u;

/** Letters and marks of the scripts whose letters a joiner or non-joiner shapes */
const JOINING_LETTER =
    /^(?=[\p{L}\p{M}])[\p{scx=Arab}\p{scx=Syrc}\p{scx=Nkoo}\p{scx=Mong}\p{scx=Thaa}\p{scx=Deva}\p{scx=Beng}\p{scx=Guru}\p{scx=Gujr}\p{scx=Orya}\p{scx=Taml}\p{scx=Telu}\p{scx=Knda}\p{scx=Mlym}\p{scx=Sinh}\p{scx=Khmr}\p{scx=Mymr}\p{scx=Tibt}\p{scx=Lana}\p{scx=Bali}\p{scx=Java}]$/u;
/** What an emoji's joiner may follow: an emoji, its skin tone, or its emoji style (kept only after an emoji). */
const EMOJI_BEFORE_JOINER = /^[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F]$/u;
const EMOJI = /^\p{Extended_Pictographic}$/u;
/** An emoji, or a keycap base (digits, `#` and `*`), which U+FE0E and U+FE0F style */
const EMOJI_STYLE_BASE = /^\p{Emoji}$/u;
const STANDARDIZED_BASE = /^[\p{Sm}\p{scx=Hani}\p{scx=Mymr}\p{scx=Phag}\p{scx=Egyp}]$/u;
const IDEOGRAPH = /^\p{Ideographic}$/u;
const MONGOLIAN_LETTER = /^(?=\p{L})\p{scx=Mong}$/u;

/** The subdivision flags in Unicode's list: England, Scotland, Wales. Tag characters anywhere else are removed. */
const SUBDIVISION_FLAGS = ['gbeng', 'gbsct', 'gbwls'].map(
    (code) =>
        `\u{1F3F4}${[...code].map((letter) => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))).join('')}\u{E007F}`
);

const isKept = (character: string, before: string | undefined, after: string | undefined) => {
    if (character === ZWNJ || character === ZWJ) {
        if (!before || !after) {
            return false;
        }
        if (JOINING_LETTER.test(before) && JOINING_LETTER.test(after)) {
            return true;
        }
        return character === ZWJ && EMOJI_BEFORE_JOINER.test(before) && EMOJI.test(after);
    }
    if (DIRECTION_MARK.test(character)) {
        if (before && DIRECTION_MARK.test(before)) {
            return false;
        }
        // Between two letters a mark changes nothing: it only orders neutrals, digits and the ends of the text. Kept
        // there, one could go in every gap between letters, room enough to hide a sentence in any script.
        return !before || !after || !LETTER.test(before) || !LETTER.test(after);
    }
    // A selector after a selector is never kept: `before` is the last character kept, so this also holds for runs.
    if (!before) {
        return false;
    }
    if (EMOJI_STYLE.test(character)) {
        return EMOJI_STYLE_BASE.test(before);
    }
    if (STANDARDIZED_SELECTOR.test(character)) {
        return STANDARDIZED_BASE.test(before);
    }
    if (IDEOGRAPHIC_SELECTOR.test(character)) {
        return IDEOGRAPH.test(before);
    }
    if (MONGOLIAN_SELECTOR.test(character)) {
        return MONGOLIAN_LETTER.test(before);
    }
    return false;
};

export const removeInvisibleCharacters = (text: string): string => {
    if (!CANDIDATE.test(text)) {
        return text;
    }
    let result = '';
    let before: string | undefined;
    for (let at = 0; at < text.length;) {
        const character = String.fromCodePoint(text.codePointAt(at)!);
        const flag =
            character === '\u{1F3F4}' ? SUBDIVISION_FLAGS.find((each) => text.startsWith(each, at)) : undefined;
        if (flag) {
            result += flag;
            before = character;
            at += flag.length;
            continue;
        }
        at += character.length;
        const after = at < text.length ? String.fromCodePoint(text.codePointAt(at)!) : undefined;
        if (!CANDIDATE.test(character) || isKept(character, before, after)) {
            result += character;
            before = character;
        }
    }
    return result;
};

export const cleanInvisibleCharacters = (text: string): { text: string; removed: number } => {
    const cleaned = removeInvisibleCharacters(text);
    return { text: cleaned, removed: [...text].length - [...cleaned].length };
};

/**
 * The raw answer is cleaned already, but JSON can write a character as an escape (`\u200B`), which only becomes the
 * character when parsed.
 */
export const removeInvisibleFromValue = (value: unknown): unknown => {
    if (typeof value === 'string') {
        return removeInvisibleCharacters(value);
    }
    if (Array.isArray(value)) {
        return value.map(removeInvisibleFromValue);
    }
    if (value && typeof value === 'object') {
        return Object.fromEntries(
            Object.entries(value).map(([key, item]) => [removeInvisibleCharacters(key), removeInvisibleFromValue(item)])
        );
    }
    return value;
};
