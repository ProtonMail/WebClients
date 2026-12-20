import { TAG } from './paragraphs';
import { getPlainText } from './runs';

const getNumbers = (text: string) => (getPlainText(text).match(/\d+/g) ?? []).sort().join(' ');
const countBrackets = (text: string) => text.match(/[([]/g)?.length ?? 0;
const getTags = (text: string) => (text.match(TAG) ?? []).sort().join('');

/**
 * Whether a shorter wording can take the place of a longer one: it has the same numbers, addresses, remarks in brackets and
 * formatted words, and isn't much shorter than it has to be: then something is missing.
 */
export const isComplete = (shorter: string, longer: string, share: number) => {
    const [length, before] = [getPlainText(shorter).length, getPlainText(longer).length];
    const addresses = longer.match(/(?:https?:\/\/|www\.)[^\s<>]+[\p{L}\p{N}/]/gu) ?? [];
    return (
        length < before &&
        length > before * share * 0.95 &&
        countBrackets(shorter) === countBrackets(longer) &&
        getNumbers(shorter) === getNumbers(longer) &&
        getTags(shorter) === getTags(longer) &&
        addresses.every((address) => shorter.includes(address))
    );
};
