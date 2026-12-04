export interface ImageFormat {
    mimeType: string;
    extension: string;
}

const PNG: ImageFormat = { mimeType: 'image/png', extension: 'png' };
const JPEG: ImageFormat = { mimeType: 'image/jpeg', extension: 'jpg' };
const WEBP: ImageFormat = { mimeType: 'image/webp', extension: 'webp' };
const GIF: ImageFormat = { mimeType: 'image/gif', extension: 'gif' };

const startsWith = (bytes: Uint8Array<ArrayBuffer>, signature: number[], offset = 0): boolean => {
    if (bytes.length < offset + signature.length) {
        return false;
    }
    return signature.every((byte, index) => {
        return bytes[offset + index] === byte;
    });
};

/**
 * Detect an image format from its leading "magic" bytes. The image backend does not tell us which
 * format it encoded (it currently sends JPEG), so the bytes are the only reliable source.
 */
export const detectImageFormat = (bytes: Uint8Array<ArrayBuffer> | undefined | null): ImageFormat | undefined => {
    if (!bytes) {
        return undefined;
    }
    if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
        return PNG;
    }
    if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
        return JPEG;
    }
    // "RIFF" .... "WEBP"
    if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) {
        return WEBP;
    }
    // "GIF8"
    if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38])) {
        return GIF;
    }
    return undefined;
};

/** Replace (or add) the filename's extension so it matches the given one. */
export const withExtension = (filename: string, extension: string): string => {
    const dotIndex = filename.lastIndexOf('.');
    const base = dotIndex > 0 ? filename.slice(0, dotIndex) : filename;
    return `${base}.${extension}`;
};

/**
 * Resolve the MIME type and filename to use for image bytes, correcting a stored label
 * (e.g. older generated images saved as ".png" while containing JPEG data).
 */
export const resolveImageFile = (
    bytes: Uint8Array<ArrayBuffer> | undefined | null,
    filename: string,
    fallbackMimeType = 'image/png'
): { mimeType: string; filename: string } => {
    const format = detectImageFormat(bytes);
    if (!format) {
        return { mimeType: fallbackMimeType, filename };
    }
    const currentExtension = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase();
    const extensionMatches = currentExtension === format.extension || (format === JPEG && currentExtension === 'jpeg');
    return {
        mimeType: format.mimeType,
        filename: extensionMatches ? filename : withExtension(filename, format.extension),
    };
};
