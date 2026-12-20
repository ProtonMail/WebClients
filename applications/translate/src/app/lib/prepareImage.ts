import { ACCEPTED_IMAGE_TYPES } from './fileKinds';
import { readImageSize } from './imageSize';

/** The longest side of an image that is sent (`HD_THUMBNAIL_MAX_SIDE` in @proton/shared). */
const MAX_IMAGE_SIDE = 1920;
const JPEG_QUALITY = 0.85;

export const MAX_IMAGE_FILE_BYTES = 20 * 1024 * 1024;

/**
 * Pixels an image may have. A file within {@link MAX_IMAGE_FILE_BYTES} can declare far more than it holds: 16384 × 16384
 * decodes to 1 GB, and it is decoded more than once (here, for the preview and for the translation). Decoded, a pixel
 * takes 4 bytes, so this allows 400 MB per copy. Assumed for legitimate images: photos and scans stay below it (a
 * 108-megapixel phone photo, the largest sensor size assumed common, fits).
 */
const MAX_IMAGE_PIXELS = 100_000_000;

export class UnsupportedImageError extends Error {}

export class TooLargeImageError extends Error {}

export const isTooLarge = (width: number, height: number) => width * height > MAX_IMAGE_PIXELS;

const blobToBase64 = (blob: Blob) =>
    new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const result = String(reader.result);
            resolve(result.slice(result.indexOf(',') + 1));
        };
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });

/**
 * The largest image whose size its first bytes don't tell. Every format accepted declares it there, so only a damaged
 * or unusual file gets here; 1 MiB keeps its one full decode small. (An assumption: a compressed image can still hold
 * many pixels in 1 MiB, but such a file is rare and the decode is refused right after, see `isTooLarge`.)
 */
const MAX_UNREAD_IMAGE_BYTES = 1024 * 1024;

/**
 * Shrinks an image to at most {@link MAX_IMAGE_SIDE} pixels on its longest side and re-encodes it as
 * JPEG, which also drops its metadata (location, camera…).
 */
export const prepareImage = async (file: Blob): Promise<string> => {
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
        throw new UnsupportedImageError(file.type);
    }

    // Refused before anything decodes it, from the size its first bytes declare
    const declared = readImageSize(new Uint8Array(await file.arrayBuffer()));
    if (declared && isTooLarge(declared.width, declared.height)) {
        throw new TooLargeImageError();
    }
    // A file whose size can't be read is decoded whole before its size is known: only a small one, which can't hold
    // more pixels than a decode may take.
    if (!declared && file.size > MAX_UNREAD_IMAGE_BYTES) {
        throw new UnsupportedImageError(file.type);
    }

    const url = URL.createObjectURL(file);
    const bitmap = new Image();
    try {
        bitmap.src = url;
        await bitmap.decode();
    } catch {
        URL.revokeObjectURL(url);
        throw new UnsupportedImageError(file.type);
    }

    // Its first bytes didn't tell: refused after this first decode, before any copy.
    if (isTooLarge(bitmap.naturalWidth, bitmap.naturalHeight)) {
        URL.revokeObjectURL(url);
        throw new TooLargeImageError();
    }

    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.naturalWidth, bitmap.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(bitmap.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) {
        URL.revokeObjectURL(url);
        throw new Error('Canvas 2D context unavailable');
    }
    // JPEG has no transparency: paint transparent areas white so dark text on them stays readable.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
    if (!blob) {
        throw new Error('Image encoding failed');
    }
    return blobToBase64(blob);
};
