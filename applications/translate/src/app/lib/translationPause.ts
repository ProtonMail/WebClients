/**
 * How long a change is waited on before it is translated, in milliseconds: what was pasted, a finished sentence
 * or another language is translated after a short pause, a text that is still being typed after a longer one.
 */
export const SETTLED_PAUSE = 600;

/** While typing: the longer the text, the more a request for it costs, and the longer the wait. */
const TYPING_PAUSE = 900;
const MAX_TYPING_PAUSE = 2000;
const PAUSE_PER_CHARACTER = 0.5;

/** More than a keystroke or a completed word changes at once: pasted, cut, cleared or dictated. */
const PASTE_SIZE = 20;

/** The end of a sentence, with what may close it: a quotation mark, a bracket. */
const SENTENCE_END = /[.!?…。！？][\])"'”’»]*$/u;

/**
 * The pause before translating `text`, which was `previous` at the last change. A pause in the middle of a
 * sentence is more often a breath than an end, so it has to be longer to count.
 */
export const getTranslationPause = (previous: string, text: string): number => {
    const isTyping = previous !== text && Math.abs(text.length - previous.length) <= PASTE_SIZE;
    if (!isTyping || SENTENCE_END.test(text)) {
        return SETTLED_PAUSE;
    }
    return Math.min(MAX_TYPING_PAUSE, Math.round(TYPING_PAUSE + text.length * PAUSE_PER_CHARACTER));
};
