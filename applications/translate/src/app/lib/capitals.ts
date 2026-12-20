const WORD = /[\p{L}\p{N}_]+/gu;
/** A word that turns into capitals on the way, such as "TubERÍAS" */
const SLIP = /^(\p{L}\p{Ll}+)(\p{Lu}{3,})$/u;

/**
 * Models write words in pieces, and once in a while they pick a piece in capitals. Names such as "PostgreSQL" are written
 * like this on purpose: they are in the source too.
 */
export const repairCapitals = (translation: string, source: string) =>
    translation.replace(WORD, (word) => {
        const [, start, end] = SLIP.exec(word) ?? [];
        return end && !source.includes(word) ? start + end.toLowerCase() : word;
    });
