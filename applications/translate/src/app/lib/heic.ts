import { TooLargeImageError, isTooLarge } from './prepareImage';

/** Close to the photo: the JPEG is what is shown, translated and drawn on, and is only shrunk later for the model. */
const JPEG_QUALITY = 0.92;

interface Box {
    type: string;
    /** Where its content starts, after its header */
    start: number;
    end: number;
}

/** The boxes of an ISO BMFF file (HEIF's container) from `start` to `end`. Stops at the first that doesn't fit. */
const readBoxes = (view: DataView, start: number, end: number) => {
    const boxes: Box[] = [];
    for (let at = start; at + 8 <= end;) {
        let size = view.getUint32(at);
        let header = 8;
        if (size === 1) {
            if (at + 16 > end) {
                break;
            }
            size = view.getUint32(at + 8) * 2 ** 32 + view.getUint32(at + 12);
            header = 16;
        } else if (size === 0) {
            // The last box, to the end
            size = end - at;
        }
        if (size < header || at + size > end) {
            break;
        }
        const type = String.fromCharCode(...[4, 5, 6, 7].map((offset) => view.getUint8(at + offset)));
        boxes.push({ type, start: at + header, end: at + size });
        at += size;
    }
    return boxes;
};

/** `skip`: the bytes before its children, in a full box. */
const findInside = (view: DataView, box: Box | undefined, type: string, skip = 0) =>
    box && readBoxes(view, box.start + skip, box.end).find((child) => child.type === type);

/**
 * The size a HEIC or HEIF file declares, read before anything decodes it: a small file can declare far more pixels
 * than the app may decode. Each image of the file (the photo, the tiles it is cut into, its thumbnail) declares its
 * size in an `ispe` box; the largest is the photo. Nothing when the file doesn't say.
 */
export const readHeifSize = (bytes: Uint8Array<ArrayBuffer>): { width: number; height: number } | undefined => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const boxes = readBoxes(view, 0, bytes.byteLength);
    if (boxes[0]?.type !== 'ftyp') {
        return undefined;
    }
    // `meta` and `ispe` are full boxes: a version and flags come before their content.
    const meta = boxes.find((box) => box.type === 'meta');
    const properties = findInside(view, findInside(view, meta, 'iprp', 4), 'ipco');
    const sizes = (properties ? readBoxes(view, properties.start, properties.end) : [])
        .filter((box) => box.type === 'ispe' && box.end - box.start >= 12)
        .map((box) => ({ width: view.getUint32(box.start + 4), height: view.getUint32(box.start + 8) }));
    return sizes.reduce<{ width: number; height: number } | undefined>(
        (largest, size) => (!largest || size.width * size.height > largest.width * largest.height ? size : largest),
        undefined
    );
};

/** The brands of HEIF files of still images and sequences, HEVC-coded or not (ISO/IEC 23008-12) */
const HEIF_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'hevm', 'hevs', 'mif1', 'mif2', 'msf1']);

/**
 * Whether the bytes are a HEIF file: an `ftyp` box first, with a HEIF brand as its major brand or among its compatible
 * ones. The name or media type a file comes with doesn't tell: a PNG named `.heic` would be decoded in full by the
 * browser before any size check.
 */
export const isHeifFile = (bytes: Uint8Array<ArrayBuffer>) => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const ftyp = readBoxes(view, 0, bytes.byteLength)[0];
    if (ftyp?.type !== 'ftyp' || ftyp.end - ftyp.start < 4) {
        return false;
    }
    const brandAt = (at: number) => String.fromCharCode(...[0, 1, 2, 3].map((offset) => view.getUint8(at + offset)));
    // The major brand, a minor version, then the compatible brands
    const brands = [brandAt(ftyp.start)];
    for (let at = ftyp.start + 8; at + 4 <= ftyp.end; at += 4) {
        brands.push(brandAt(at));
    }
    return brands.some((brand) => HEIF_BRANDS.has(brand));
};

/** Not a HEIF file, or one that doesn't declare its size, which every HEIF image must (`ispe`). */
export class UnreadableHeicError extends Error {
    constructor() {
        super('The file is not a HEIF image that declares its size');
        this.name = 'UnreadableHeicError';
    }
}

/**
 * How long libheif may take for one photo. Assumption: a photo within the pixel limit decodes in well under this on
 * any machine the app supports; past it the decoder is taken as stuck, and the user is told instead of waiting.
 */
const DECODE_TIMEOUT_MS = 60_000;

interface Decoded {
    source: CanvasImageSource;
    width: number;
    height: number;
    release: () => void;
}

/** Safari shows HEIC itself: then there's no decoder to download. */
const decodeInBrowser = async (file: Blob): Promise<Decoded | undefined> => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    try {
        image.src = url;
        await image.decode();
    } catch {
        URL.revokeObjectURL(url);
        return undefined;
    }
    if (!image.naturalWidth || !image.naturalHeight) {
        URL.revokeObjectURL(url);
        return undefined;
    }
    return {
        source: image,
        width: image.naturalWidth,
        height: image.naturalHeight,
        release: () => URL.revokeObjectURL(url),
    };
};

/** libheif, built to JavaScript: loaded only for the first HEIC photo of a browser that can't show it. */
const decodeWithLibheif = async (file: Blob): Promise<Decoded> => {
    const { heicTo } = await import(
        /* webpackChunkName: "heic-to" */
        'heic-to/csp'
    );
    const decoding = heicTo({ blob: file, type: 'bitmap' });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
            // The decoder can't be stopped: a bitmap it gives later is let go at once.
            void decoding.then((late) => late.close()).catch(() => {});
            reject(new Error('HEIC decoding timed out'));
        }, DECODE_TIMEOUT_MS);
    });
    try {
        const bitmap = await Promise.race([decoding, timeout]);
        return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } finally {
        clearTimeout(timer);
    }
};

const toJpegName = (name: string) => `${name.replace(/\.(heic|heif)s?$/i, '') || 'photo'}.jpg`;

/**
 * Throws {@link TooLargeImageError} for a photo with too many pixels, {@link UnreadableHeicError} for a file that isn't
 * HEIF or doesn't declare its size, and other errors when it can't be decoded.
 */
export const convertHeicToJpeg = async (file: File): Promise<File> => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Only then is its size known before decoding: anything else is refused, not handed to a decoder.
    const declared = isHeifFile(bytes) ? readHeifSize(bytes) : undefined;
    if (!declared) {
        throw new UnreadableHeicError();
    }
    if (isTooLarge(declared.width, declared.height)) {
        throw new TooLargeImageError();
    }

    const decoded = (await decodeInBrowser(file)) ?? (await decodeWithLibheif(file));
    const canvas = document.createElement('canvas');
    try {
        // Decoded larger than it declared: refused before any copy.
        if (isTooLarge(decoded.width, decoded.height)) {
            throw new TooLargeImageError();
        }
        canvas.width = decoded.width;
        canvas.height = decoded.height;
        const context = canvas.getContext('2d');
        if (!context) {
            throw new Error('Canvas 2D context unavailable');
        }
        context.drawImage(decoded.source, 0, 0);
        const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
        if (!jpeg) {
            throw new Error('Image encoding failed');
        }
        return new File([jpeg], toJpegName(file.name), { type: 'image/jpeg', lastModified: file.lastModified });
    } finally {
        decoded.release();
        // A canvas of the photo's size holds its pixels until it is collected: given back now.
        canvas.width = 0;
        canvas.height = 0;
    }
};
