/**
 * The speed follows how much is still to be written: it trails the stream by about `STREAMING_LAG`, which is
 * as fast as the stream itself, and changes gradually, so a new chunk speeds the writing up rather than
 * making it jump. Once the stream has ended, the rest is written faster.
 */

/** How far behind the stream the writing is, in seconds. */
const STREAMING_LAG = 0.2;
/** The same, once the whole text is there. */
const FINISHING_LAG = 0.1;
/** Characters per second at the least, so that the last few don't crawl. */
const MIN_SPEED = 60;
/** How quickly the speed follows the stream, in seconds. Longer is steadier, shorter keeps closer to it. */
const SPEED_SMOOTHING = 0.12;

export interface SmoothTextState {
    /** How much of the text is written: a fraction of a character too, which the next frames add to. */
    position: number;
    /** Characters per second. */
    speed: number;
}

export const getCommonPrefixLength = (a: string, b: string) => {
    const length = Math.min(a.length, b.length);
    let index = 0;
    while (index < length && a.charCodeAt(index) === b.charCodeAt(index)) {
        index++;
    }
    return index;
};

export const getShownLength = (text: string, position: number) => {
    const length = Math.min(text.length, Math.floor(position));
    const previous = text.charCodeAt(length - 1);
    // A high surrogate: the character it starts is shown whole.
    return length > 0 && length < text.length && previous >= 0xd800 && previous <= 0xdbff ? length + 1 : length;
};

/** Moves the writing on by `elapsed` seconds towards the end of a text that is `length` long. */
export const advance = (
    state: SmoothTextState,
    length: number,
    elapsed: number,
    isStreaming: boolean
): SmoothTextState => {
    const remaining = length - state.position;
    if (remaining <= 0) {
        return { position: length, speed: 0 };
    }
    const wanted = Math.max(MIN_SPEED, remaining / (isStreaming ? STREAMING_LAG : FINISHING_LAG));
    const speed = state.speed + (wanted - state.speed) * (1 - Math.exp(-elapsed / SPEED_SMOOTHING));
    return { position: Math.min(length, state.position + speed * elapsed), speed };
};
