import { isRecord } from './guards';
import { removeInvisibleFromValue } from './invisibleCharacters';

/**
 * The JSON value between the first `open` and the last `close` in a model's answer, without invisible characters. This
 * tolerates a code fence or text around the JSON. Every reader of a model's JSON answer goes through here, so untrusted
 * output is parsed and cleaned in one place.
 */
const parseAnswerValue = (raw: string, open: '{' | '[', close: '}' | ']'): unknown => {
    const start = raw.indexOf(open);
    const end = raw.lastIndexOf(close);
    if (start === -1 || end <= start) {
        return undefined;
    }
    try {
        return removeInvisibleFromValue(JSON.parse(raw.slice(start, end + 1)));
    } catch {
        return undefined;
    }
};

/** The JSON object in a model's answer, or undefined if there is none or it doesn't parse. */
export const parseAnswerObject = (raw: string): Record<string, unknown> | undefined => {
    const data = parseAnswerValue(raw, '{', '}');
    return isRecord(data) && !Array.isArray(data) ? data : undefined;
};

/** The JSON array in a model's answer, or undefined if there is none or it doesn't parse. */
export const parseAnswerArray = (raw: string): unknown[] | undefined => {
    const data = parseAnswerValue(raw, '[', ']');
    return Array.isArray(data) ? data : undefined;
};
