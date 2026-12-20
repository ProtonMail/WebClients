import {
    PDFArray,
    PDFDict,
    PDFFlateStream,
    PDFName,
    PDFNumber,
    PDFRawStream,
    PDFStream,
    decodePDFRawStream,
    type PDFObject,
    type PDFRef,
} from '@cantoo/pdf-lib';
import { Unzlib } from 'fflate';

import { ContentLimit, TooMuchContentError, parse } from './content';
import type { Outline } from './outlines';

/** The same font can be stored several times in a document, each time with other letters. */
export interface StoredFont {
    ref: PDFRef;
    /** Bytes per letter in the text that uses it */
    codeSize: 1 | 2;
    /** In thousandths of the font size */
    getWidth: (code: number) => number;
    /** Letters that are drawn by commands of the document. PDFium has no shapes for them. */
    drawn?: (code: number) => Outline | undefined;
}

const name = (text: string) => PDFName.of(text);

/** Decoded a piece at a time, to stop as soon as a stream is larger than it may be. */
const DECODE_STEP = 64 * 1024;
/**
 * Packed bytes given to the inflater at once. DEFLATE writes at most 258 bytes from 2 bits (a ratio of about 1,032),
 * so one push of 16 KiB makes at most about 16.5 MiB before its output is counted.
 */
const INFLATE_STEP = 16 * 1024;
const FLATE = new Set(['FlateDecode', 'Fl']);
const INFLATING = new Set(['FlateDecode', 'Fl', 'LZWDecode', 'LZW']);

const getNumber = (from: PDFDict | undefined, key: string, usual: number) => {
    const value = from?.lookup(name(key));
    return value instanceof PDFNumber ? value.asNumber() : usual;
};

const getFilters = (dict: PDFDict) => {
    const filter = dict.lookup(name('Filter'));
    const list = filter instanceof PDFArray ? filter.asArray().map((each) => dict.context.lookup(each)) : [filter];
    return list.flatMap((each) => (each instanceof PDFName ? [each.decodeText()] : []));
};

/** zlib data inflated within `limit`. A stream damaged at its end gives what came before, as pdf-lib does. */
const inflate = (packed: Uint8Array<ArrayBuffer>, limit: ContentLimit): Uint8Array<ArrayBuffer> => {
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let total = 0;
    const inflater = new Unzlib((chunk) => {
        limit.takeBytes(chunk.length);
        // fflate's output is always in an ArrayBuffer of its own.
        chunks.push(chunk as Uint8Array<ArrayBuffer>);
        total += chunk.length;
    });
    try {
        for (let from = 0; from < packed.length; from += INFLATE_STEP) {
            inflater.push(packed.subarray(from, from + INFLATE_STEP));
        }
        // Ended apart from the data: what a damaged end would throw away has been handed over before.
        inflater.push(new Uint8Array(0), true);
    } catch (error) {
        if (error instanceof TooMuchContentError) {
            throw error;
        }
    }
    const out = new Uint8Array(total);
    let at = 0;
    for (const chunk of chunks) {
        out.set(chunk, at);
        at += chunk.length;
    }
    return out;
};

/** Filters that make their input smaller, never larger: text forms of binary data */
const SHRINKING = new Set(['ASCIIHexDecode', 'AHx', 'ASCII85Decode', 'A85']);

/** Decoded by pdf-lib, counted a piece at a time: LZW comes out of it a small block at a time, the rest never grows. */
const decodeWithPdfLib = (stream: PDFRawStream, limit: ContentLimit): Uint8Array<ArrayBuffer> => {
    const decoder = decodePDFRawStream(stream);
    for (let step = decoder.getBytes(DECODE_STEP).length; step; step = decoder.getBytes(DECODE_STEP).length) {
        limit.takeBytes(step);
    }
    // Decoded already: this only hands over all of it.
    return new Uint8Array(decoder.decode());
};

/** The full names of the filters that shrink, which are all pdf-lib knows */
const FULL_NAMES: Record<string, string> = { AHx: 'ASCIIHexDecode', A85: 'ASCII85Decode' };

/**
 * A stream that `FlateDecode` inflates. pdf-lib inflates a whole block before anything can be counted, which a small
 * stream can make hundreds of MB, so it is inflated here, the output counted as it comes. `FlateDecode` must come last,
 * after nothing or only filters that shrink (ASCII hex or 85), which pdf-lib decodes first: anything else with it is
 * refused, as no document needs it. A predictor in `DecodeParms` is left as it is, as pdf-lib leaves it.
 */
const decodeFlate = (
    stream: PDFRawStream,
    filters: string[],
    flateAt: number,
    limit: ContentLimit
): Uint8Array<ArrayBuffer> => {
    const front = filters.slice(0, flateAt);
    if (flateAt !== filters.length - 1 || !front.every((filter) => SHRINKING.has(filter))) {
        throw new TooMuchContentError();
    }
    // pdf-lib keeps a file's bytes in an ArrayBuffer, as it was given them.
    let packed = stream.contents as Uint8Array<ArrayBuffer>;
    if (front.length) {
        const dict = stream.dict.context.obj({ Filter: front.map((filter) => FULL_NAMES[filter] ?? filter) });
        // No larger than the stream itself: nothing to count.
        packed = new Uint8Array(decodePDFRawStream(PDFRawStream.of(dict, packed)).decode());
    }
    return inflate(packed, limit);
};

/**
 * The stream's bytes, decoded. Throws a `TooMuchContentError` as soon as they are more than `limit` allows, by default
 * what one page may have: a small stream can inflate to hundreds of MB.
 */
export const decode = (stream: PDFStream, limit = new ContentLimit()): Uint8Array<ArrayBuffer> => {
    if (stream instanceof PDFRawStream) {
        const filters = getFilters(stream.dict);
        // Each inflates up to a thousand times: two in a row, a million. No document needs more than one.
        if (filters.filter((filter) => INFLATING.has(filter)).length > 1) {
            throw new TooMuchContentError();
        }
        const flateAt = filters.findIndex((filter) => FLATE.has(filter));
        if (flateAt >= 0) {
            return decodeFlate(stream, filters, flateAt, limit);
        }
        return decodeWithPdfLib(stream, limit);
    }
    if (stream instanceof PDFFlateStream) {
        // Made by pdf-lib itself, from bytes it was given, never from the file.
        const bytes = new Uint8Array(stream.getUnencodedContents());
        limit.takeBytes(bytes.length);
        return bytes;
    }
    throw new Error('Unknown kind of stream');
};

const toNumbers = (list: PDFObject | undefined) =>
    list instanceof PDFArray
        ? Array.from({ length: list.size() }, (_, index) => {
              const value = list.lookup(index);
              return value instanceof PDFNumber ? value.asNumber() : 0;
          })
        : [];

/** Names of the letters by their codes: `[32 /space 65 /A /B]` */
const readNames = (encoding: PDFObject | undefined) => {
    const names = new Map<number, PDFName>();
    const list = encoding instanceof PDFDict ? encoding.lookup(name('Differences')) : undefined;
    let code = 0;
    for (let at = 0; list instanceof PDFArray && at < list.size(); at++) {
        const item = list.lookup(at);
        if (item instanceof PDFNumber) {
            code = item.asNumber();
        } else if (item instanceof PDFName) {
            names.set(code++, item);
        }
    }
    return names;
};

/** The shape drawn by a letter's commands. Undefined if they do more than fill one. */
const readDrawnOutline = (commands: Uint8Array<ArrayBuffer>, [scaleX, , , scaleY]: number[]): Outline | undefined => {
    const outline: Outline = [];
    let [x, y] = [0, 0];
    const add = (...points: number[]) => {
        outline.at(-1)?.push(points.map((value, index) => value * (index % 2 ? scaleY : scaleX) * 1000));
        [x, y] = points.slice(-2);
    };
    for (const { op, args } of parse(commands)) {
        const points = args.map((arg) => (arg.kind === 'number' ? arg.value : 0));
        if (op === 'm') {
            outline.push([]);
            add(...points);
        } else if (op === 'l' || op === 'c') {
            add(...points);
        } else if (op === 'v') {
            add(x, y, ...points);
        } else if (op === 'y') {
            add(...points, ...points.slice(-2));
        } else if (!['d0', 'd1', 'h', 'f', 'F', 'q', 'Q'].includes(op)) {
            return undefined;
        }
    }
    const closed = outline.filter((contour) => contour.length > 2);
    return closed.length ? closed : undefined;
};

/** A font whose letters are small drawings. Browsers store fonts with variable weights like this. */
const readDrawnFont = (dict: PDFDict, ref: PDFRef): StoredFont | undefined => {
    const matrix = toNumbers(dict.lookup(name('FontMatrix')));
    const drawings = dict.lookup(name('CharProcs'));
    if (!(drawings instanceof PDFDict) || !(matrix[0] > 0) || !matrix[3] || matrix[1] || matrix[2]) {
        return undefined;
    }
    const widths = toNumbers(dict.lookup(name('Widths')));
    const first = getNumber(dict, 'FirstChar', 0);
    const names = readNames(dict.lookup(name('Encoding')));
    return {
        ref,
        codeSize: 1,
        getWidth: (code) => (widths[code - first] ?? 0) * matrix[0] * 1000,
        drawn: (code) => {
            const drawing = names.has(code) ? drawings.lookup(names.get(code)!) : undefined;
            return drawing instanceof PDFStream ? readDrawnOutline(decode(drawing), matrix) : undefined;
        },
    };
};

/** Codes have two bytes in the fonts this is for. */
const MAX_CODE = 0xffff;
/** Sound fonts give each code one width. A crafted one could keep us busy with the same ranges for hours. */
const MAX_WIDTHS = 4 * MAX_CODE;

/** Widths by code: `first [widths]` or `first last width`, one after the other */
const readWidths = (list: PDFObject | undefined) => {
    const widths = new Map<number, number>();
    let total = 0;
    for (let at = 0; list instanceof PDFArray && at + 1 < list.size();) {
        const first = list.lookup(at, PDFNumber).asNumber();
        const next = list.lookup(at + 1);
        if (next instanceof PDFArray) {
            toNumbers(next).forEach((width, index) => widths.set(first + index, width));
            at += 2;
        } else {
            const start = Math.max(first, 0);
            const last = Math.min(list.lookup(at + 1, PDFNumber).asNumber(), MAX_CODE);
            const width = list.lookup(at + 2, PDFNumber).asNumber();
            total += Math.max(last - start, 0);
            if (total > MAX_WIDTHS) {
                throw new Error('The font has too many widths');
            }
            for (let code = start; code <= last; code++) {
                widths.set(code, width);
            }
            at += 3;
        }
    }
    return widths;
};

/** Undefined if more text can't be shown with the font. It throws when the font is damaged. */
export const readStoredFont = (dict: PDFDict, ref: PDFRef): StoredFont | undefined => {
    if (dict.lookup(name('Subtype')) === name('Type3')) {
        return readDrawnFont(dict, ref);
    }
    const descendants = dict.lookupMaybe(name('DescendantFonts'), PDFArray);
    const details = descendants ? descendants.lookup(0, PDFDict) : dict;
    const description = details.lookupMaybe(name('FontDescriptor'), PDFDict);
    // A font that isn't in the document looks different on every device. The bundled ones are like the usual ones.
    if (!description || !['FontFile', 'FontFile2', 'FontFile3'].some((key) => description.has(name(key)))) {
        return undefined;
    }
    if (!descendants) {
        const widths = toNumbers(dict.lookup(name('Widths')));
        const first = getNumber(dict, 'FirstChar', 0);
        const usual = getNumber(description, 'MissingWidth', 0);
        return widths.length ? { ref, codeSize: 1, getWidth: (code) => widths[code - first] ?? usual } : undefined;
    }
    if (dict.lookup(name('Encoding')) !== name('Identity-H')) {
        return undefined;
    }
    const widths = readWidths(details.lookup(name('W')));
    const usual = getNumber(details, 'DW', 1000);
    return { ref, codeSize: 2, getWidth: (code) => widths.get(code) ?? usual };
};
