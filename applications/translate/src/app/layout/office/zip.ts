/**
 * A file can claim billions of entries, or parts that unpack to hundreds of megabytes from a few hundred kilobytes, and
 * the page would freeze or run out of memory unpacking them. Here every entry is read from the central directory with
 * bounds checks, its declared size is checked before anything is inflated, and the output is counted as it comes, so
 * that a part that unpacks to more than it declared stops there.
 */
import { Inflate, strFromU8 } from 'fflate';

import { LayoutError } from '../errors';

export type Files = Record<string, Uint8Array<ArrayBuffer>>;

/**
 * Entries in one package. A Word file has about twenty parts of its own (styles, settings, theme, fonts, numbering,
 * properties and their relationships), plus a header and a footer of up to three kinds per section and one entry per
 * picture. A PowerPoint deck has about four entries per slide (the slide, its relationships, its notes and theirs),
 * plus layouts and pictures: a deck of 1,000 slides with notes is about 4,000 entries. 10,000 leaves room for such a
 * deck with its pictures, and reading 10,000 directory entries takes a few milliseconds, where a forged count of four
 * billion took minutes.
 */
export const MAX_ENTRIES = 10_000;
/**
 * The unpacked size of one XML part (`.xml`, `.rels`). The most text a plan may translate is 1 MiB of characters
 * (`maxDocumentBytes` of the paid tier, `lib/tiers.ts`). A Word paragraph of about 300 characters in about five runs,
 * each run with its own properties (about 150 bytes), and the paragraph's properties (about 300 bytes), is about
 * 1,350 bytes of XML: 4.5 bytes per character, so 1 MiB of text is about 5 MiB of XML. 32 MiB leaves more than six
 * times that for tables, fields and heavier formatting, and keeps the DOM that is built from one part within what a tab
 * can hold.
 */
export const MAX_XML_PART_BYTES = 32 * 1024 * 1024;
/**
 * The unpacked size of any other part: pictures, fonts, embedded files. These are packed already (PNG, JPEG, fonts),
 * so they unpack to about their packed size, and the largest Office file a plan accepts is 50 MiB (`maxPdfBytes` of the
 * paid tier, which Office files share). 64 MiB is above that.
 */
const MAX_OTHER_PART_BYTES = 64 * 1024 * 1024;
/**
 * All parts together, unpacked. The largest Office file a plan accepts is 50 MiB (`maxPdfBytes` of the paid tier):
 * its pictures and fonts unpack to about their packed size, and its XML, within the plan's 1 MiB of text, to a few
 * MiB more. Three times the largest file leaves room for heavy formatting; the preview packs and draws all of it again
 * for every draft, so a 480 MiB package made from a file of 545 KiB froze the tab.
 */
const MAX_UNPACKED_BYTES = 150 * 1024 * 1024;
/**
 * Compressed bytes given to the inflater at once. DEFLATE writes at most 258 bytes from 2 bits (a ratio of about
 * 1,032), so one push of 16 KiB makes at most about 16.5 MiB before its output is counted.
 */
const INFLATE_STEP = 16 * 1024;

const END_OF_DIRECTORY = 0x06054b50;
const ZIP64_LOCATOR = 0x07064b50;
const ZIP64_END_OF_DIRECTORY = 0x06064b50;
const DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_HEADER = 0x04034b50;
/** The end of the central directory is 22 bytes, followed by a comment of at most 65,535 bytes. */
const MAX_END_SEARCH = 22 + 0xffff;
const STORED = 0;
const DEFLATED = 8;
const ENCRYPTED_FLAG = 1;
const UTF8_FLAG = 0x800;
const XML_PART = /\.(xml|rels)$/i;

const damaged = () => new LayoutError('damaged');

/**
 * A part's name as Office writes it: segments separated by `/`, none empty, `.` or `..`, no backslash and no leading
 * `/`. Other names can be read as another part by another reader, such as the preview's, so they are refused.
 */
const isPlainName = (name: string) =>
    !name.includes('\\') && name.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');

const getPartLimit = (name: string) => (XML_PART.test(name) ? MAX_XML_PART_BYTES : MAX_OTHER_PART_BYTES);

const inflatePart = (packed: Uint8Array<ArrayBuffer>, declared: number) => {
    const output = new Uint8Array(declared);
    let written = 0;
    const inflater = new Inflate((chunk) => {
        if (written + chunk.length > declared) {
            throw damaged();
        }
        output.set(chunk, written);
        written += chunk.length;
    });
    try {
        if (!packed.length) {
            inflater.push(packed, true);
        }
        for (let from = 0; from < packed.length; from += INFLATE_STEP) {
            inflater.push(packed.subarray(from, from + INFLATE_STEP), from + INFLATE_STEP >= packed.length);
        }
    } catch {
        throw damaged();
    }
    return written === declared ? output : output.slice(0, written);
};

/** Throws a `LayoutError` (`damaged`) for a package that is broken or beyond the limits. */
export const unpackOffice = (data: Uint8Array<ArrayBuffer>): Files => {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const u16 = (at: number) => {
        if (at < 0 || at + 2 > data.length) {
            throw damaged();
        }
        return view.getUint16(at, true);
    };
    const u32 = (at: number) => {
        if (at < 0 || at + 4 > data.length) {
            throw damaged();
        }
        return view.getUint32(at, true);
    };
    const u64 = (at: number) => {
        const low = u32(at);
        const high = u32(at + 4);
        // Beyond 2^53 nothing in this file can be addressed anyway.
        if (high > 0x1fffff) {
            throw damaged();
        }
        return high * 0x100000000 + low;
    };

    let end = -1;
    for (let at = data.length - 22; at >= Math.max(0, data.length - MAX_END_SEARCH); at--) {
        if (view.getUint32(at, true) === END_OF_DIRECTORY) {
            end = at;
            break;
        }
    }
    if (end < 0) {
        throw damaged();
    }
    let count = u16(end + 10);
    let offset = u32(end + 16);
    let size = u32(end + 12);
    if (end >= 20 && u32(end - 20) === ZIP64_LOCATOR) {
        const record = u64(end - 12);
        if (u32(record) === ZIP64_END_OF_DIRECTORY) {
            count = u64(record + 32);
            size = u64(record + 40);
            offset = u64(record + 48);
        }
    }
    if (count > MAX_ENTRIES) {
        throw damaged();
    }
    const directoryEnd = offset + size;
    if (directoryEnd > data.length) {
        throw damaged();
    }

    const files: Files = {};
    const names = new Set<string>();
    const entries: {
        name: string;
        method: number;
        local: number;
        start: number;
        packedSize: number;
        unpackedSize: number;
    }[] = [];
    let unpacked = 0;
    let at = offset;
    for (let index = 0; index < count; index++) {
        if (at + 46 > directoryEnd || u32(at) !== DIRECTORY_ENTRY) {
            throw damaged();
        }
        const flags = u16(at + 8);
        const method = u16(at + 10);
        let packedSize = u32(at + 20);
        let unpackedSize = u32(at + 24);
        const nameLength = u16(at + 28);
        const extraLength = u16(at + 30);
        const commentLength = u16(at + 32);
        let local = u32(at + 42);
        const nameStart = at + 46;
        const extraStart = nameStart + nameLength;
        const next = extraStart + extraLength + commentLength;
        if (next > directoryEnd) {
            throw damaged();
        }
        const name = strFromU8(data.subarray(nameStart, extraStart), !(flags & UTF8_FLAG));
        // Sizes and offsets too large for 32 bits are in the ZIP64 extra field, in this order.
        if (packedSize === 0xffffffff || unpackedSize === 0xffffffff || local === 0xffffffff) {
            for (let field = extraStart; field + 4 <= extraStart + extraLength; field += 4 + u16(field + 2)) {
                if (u16(field) !== 1) {
                    continue;
                }
                let value = field + 4;
                if (unpackedSize === 0xffffffff) {
                    unpackedSize = u64(value);
                    value += 8;
                }
                if (packedSize === 0xffffffff) {
                    packedSize = u64(value);
                    value += 8;
                }
                if (local === 0xffffffff) {
                    local = u64(value);
                }
                break;
            }
        }
        at = next;

        if (name.endsWith('/')) {
            continue;
        }
        // Part names don't differ by case alone (OPC), so two such entries are one name given twice.
        const key = name.toLowerCase();
        if (!isPlainName(name) || names.has(key)) {
            throw damaged();
        }
        names.add(key);
        if (flags & ENCRYPTED_FLAG || (method !== STORED && method !== DEFLATED)) {
            throw damaged();
        }
        const limit = getPartLimit(name);
        unpacked += unpackedSize;
        if (unpackedSize > limit || unpacked > MAX_UNPACKED_BYTES) {
            throw damaged();
        }
        // DEFLATE never takes much more room than the data it packs: more is padding, such as empty blocks that cost
        // time to read and give nothing.
        if (method === DEFLATED && packedSize > unpackedSize + Math.ceil(unpackedSize / 1024) + 1024) {
            throw damaged();
        }
        if (u32(local) !== LOCAL_HEADER) {
            throw damaged();
        }
        const start = local + 30 + u16(local + 26) + u16(local + 28);
        if (start + packedSize > data.length) {
            throw damaged();
        }
        entries.push({ name, method, local, start, packedSize, unpackedSize });
    }

    // Each entry has bytes of its own: entries that share them would inflate the same data again and again, and are
    // read differently by different readers.
    const ranges = [...entries].sort((a, b) => a.local - b.local);
    for (let index = 1; index < ranges.length; index++) {
        const previous = ranges[index - 1];
        if (ranges[index].local < previous.start + previous.packedSize) {
            throw damaged();
        }
    }

    for (const { name, method, start, packedSize, unpackedSize } of entries) {
        const packed = data.subarray(start, start + packedSize);
        if (method === STORED) {
            if (packedSize !== unpackedSize) {
                throw damaged();
            }
            files[name] = packed.slice();
            continue;
        }
        files[name] = inflatePart(packed, unpackedSize);
    }
    return files;
};
