/** Writes a small font in the Compact Font Format, as PDFs embed it. */
import { concat } from './content';
import type { Outline } from './outlines';

export interface Drawing {
    outline: Outline;
    /** In thousandths of the font size */
    width: number;
}

type Bytes = Uint8Array<ArrayBuffer>;

const HEADER = [1, 0, 4, 4];
/** Names every reader knows have numbers below this, so they needn't be written down. */
const STANDARD_STRINGS = 391;
const enum Operator {
    Charset = 15,
    CharStrings = 17,
    Private = 18,
    LineTo = 5,
    CurveTo = 8,
    End = 14,
    MoveTo = 21,
}

const toBytes = (values: number[]): Bytes => new Uint8Array(values);
const toWord = (value: number) => [(value >> 8) & 255, value & 255];

/** A number in a letter's shape */
const toNumber = (value: number) => {
    if (Math.abs(value) <= 107) {
        return [value + 139];
    }
    if (Math.abs(value) <= 1131) {
        const rest = Math.abs(value) - 108;
        return [(value > 0 ? 247 : 251) + (rest >> 8), rest & 255];
    }
    return [28, ...toWord(value)];
};

/** Always five bytes, so that tables keep their size while places in the file are filled in. */
const toFixedNumber = (value: number) => [29, ...toWord(value >> 16), ...toWord(value)];

const toIndex = (items: Bytes[]): Bytes => {
    if (!items.length) {
        return toBytes([0, 0]);
    }
    let end = 1;
    const ends = [end, ...items.map((item) => (end += item.length))];
    return concat([
        toBytes([...toWord(items.length), 4, ...ends.flatMap((at) => [...toWord(at >> 16), ...toWord(at)])]),
        ...items,
    ]);
};

const toCharString = ({ outline, width }: Drawing): Bytes => {
    // The width comes first. Without a usual width in the font, it is written as it is.
    const out = toNumber(Math.round(width));
    let [x, y] = [0, 0];
    const toSteps = (points: number[]) =>
        points.flatMap((value, index) => {
            const at = Math.round(value);
            const step = at - (index % 2 ? y : x);
            if (index % 2) {
                y = at;
            } else {
                x = at;
            }
            return toNumber(step);
        });
    for (const [start, ...lines] of outline) {
        out.push(...toSteps(start), Operator.MoveTo);
        for (const points of lines) {
            out.push(...toSteps(points), points.length === 2 ? Operator.LineTo : Operator.CurveTo);
        }
    }
    return toBytes([...out, Operator.End]);
};

/** The letters' numbers are their positions, from 1 on: 0 is for missing ones. */
export const writeFont = (name: string, drawings: Drawing[]): Bytes => {
    const toAscii = (text: string) => toBytes([...text].map((char) => char.charCodeAt(0) & 127));
    const names = toIndex([toAscii(name)]);
    const strings = toIndex(drawings.map((_, index) => toAscii(`g${index + 1}`)));
    const charset = toBytes([0, ...drawings.flatMap((_, index) => toWord(STANDARD_STRINGS + index))]);
    const charStrings = toIndex([{ outline: [], width: 0 }, ...drawings].map(toCharString));
    const getTable = (at: number) =>
        toIndex([
            toBytes([
                ...toFixedNumber(at),
                Operator.Charset,
                ...toFixedNumber(at + charset.length),
                Operator.CharStrings,
                ...toFixedNumber(0),
                ...toFixedNumber(at + charset.length + charStrings.length),
                Operator.Private,
            ]),
        ]);
    const start = [toBytes(HEADER), names, getTable(0), strings, toIndex([])].reduce(
        (sum, { length }) => sum + length,
        0
    );
    return concat([toBytes(HEADER), names, getTable(start), strings, toIndex([]), charset, charStrings]);
};
