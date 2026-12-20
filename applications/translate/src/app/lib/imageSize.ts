/**
 * The size an image declares in its first bytes, read before anything decodes it: a small file can declare 16384 ×
 * 16384 pixels, which decode to 1 GB. Covers the formats the app draws (JPEG, PNG, WebP, GIF). HEIC photos, which
 * become JPEG first, have theirs read in heic.ts.
 */
export interface ImageSize {
    width: number;
    height: number;
    /** It may be shown turned a quarter, as EXIF data can ask: its width and height are then swapped on screen. */
    isTurned: boolean;
}

const startsWith = (bytes: Uint8Array<ArrayBuffer>, at: number, text: string) =>
    [...text].every((character, index) => bytes[at + index] === character.charCodeAt(0));

const read16 = (bytes: Uint8Array<ArrayBuffer>, at: number, isLittleEndian = false) =>
    isLittleEndian ? bytes[at] | (bytes[at + 1] << 8) : (bytes[at] << 8) | bytes[at + 1];

const read32 = (bytes: Uint8Array<ArrayBuffer>, at: number, isLittleEndian = false) =>
    isLittleEndian
        ? (read16(bytes, at, true) + read16(bytes, at + 2, true) * 0x10000) >>> 0
        : (read16(bytes, at) * 0x10000 + read16(bytes, at + 2)) >>> 0;

/** Whether the EXIF data of a JPEG (an APP1 segment from `start` to `end`) turns the image a quarter. */
const isTurnedByExif = (bytes: Uint8Array<ArrayBuffer>, start: number, end: number) => {
    if (!startsWith(bytes, start, 'Exif\0\0')) {
        return false;
    }
    const tiff = start + 6;
    const isLittleEndian = startsWith(bytes, tiff, 'II');
    const directory = tiff + read32(bytes, tiff + 4, isLittleEndian);
    const count = directory + 2 <= end ? read16(bytes, directory, isLittleEndian) : 0;
    for (let entry = directory + 2, index = 0; index < count && entry + 12 <= end; index++, entry += 12) {
        if (read16(bytes, entry, isLittleEndian) === 0x0112) {
            // Orientations 5 to 8 turn the image a quarter, one way or the other.
            return read16(bytes, entry + 8, isLittleEndian) >= 5;
        }
    }
    return false;
};

/** Start-of-frame markers, which hold the size: all of C0 to CF but C4 (tables), C8 (reserved) and CC (tables). */
const isFrameStart = (marker: number) => marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);

const readJpegSize = (bytes: Uint8Array<ArrayBuffer>): ImageSize | undefined => {
    let isTurned = false;
    let at = 2;
    while (at + 4 <= bytes.length) {
        if (bytes[at] !== 0xff) {
            return undefined;
        }
        const marker = bytes[at + 1];
        if (marker === 0xff) {
            // Fill byte
            at++;
            continue;
        }
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
            // Markers without a length
            at += 2;
            continue;
        }
        if (marker === 0xda || marker === 0xd9) {
            // The picture data starts, or the file ends, before any size.
            return undefined;
        }
        const length = read16(bytes, at + 2);
        if (length < 2) {
            return undefined;
        }
        const end = at + 2 + length;
        if (isFrameStart(marker)) {
            if (at + 9 > bytes.length) {
                return undefined;
            }
            return { height: read16(bytes, at + 5), width: read16(bytes, at + 7), isTurned };
        }
        if (marker === 0xe1) {
            isTurned ||= isTurnedByExif(bytes, at + 4, Math.min(end, bytes.length));
        }
        at = end;
    }
    return undefined;
};

const readWebpSize = (bytes: Uint8Array<ArrayBuffer>): ImageSize | undefined => {
    if (startsWith(bytes, 12, 'VP8 ') && bytes.length >= 30) {
        return { width: read16(bytes, 26, true) & 0x3fff, height: read16(bytes, 28, true) & 0x3fff, isTurned: false };
    }
    if (startsWith(bytes, 12, 'VP8L') && bytes.length >= 25) {
        const bits = read32(bytes, 21, true);
        return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, isTurned: false };
    }
    if (startsWith(bytes, 12, 'VP8X') && bytes.length >= 30) {
        const read24 = (at: number) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
        // With EXIF data (flag 8), it may be turned: not worth reading it for so rare a case.
        return { width: read24(24) + 1, height: read24(27) + 1, isTurned: (bytes[20] & 8) !== 0 };
    }
    return undefined;
};

export const readImageSize = (bytes: Uint8Array<ArrayBuffer>): ImageSize | undefined => {
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
        return readJpegSize(bytes);
    }
    if (startsWith(bytes, 0, '\x89PNG\r\n\x1a\n') && startsWith(bytes, 12, 'IHDR') && bytes.length >= 24) {
        return { width: read32(bytes, 16), height: read32(bytes, 20), isTurned: false };
    }
    if ((startsWith(bytes, 0, 'GIF87a') || startsWith(bytes, 0, 'GIF89a')) && bytes.length >= 10) {
        return { width: read16(bytes, 6, true), height: read16(bytes, 8, true), isTurned: false };
    }
    if (startsWith(bytes, 0, 'RIFF') && startsWith(bytes, 8, 'WEBP')) {
        return readWebpSize(bytes);
    }
    return undefined;
};
