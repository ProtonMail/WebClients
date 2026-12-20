import type { TranslateMode } from '../components/Header';

/** In a module of its own, so that the app can tell where a dropped file goes without loading the modes themselves. */

export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
/**
 * HEIC and HEIF photos, which iPhones take, and their sequences (bursts, Live Photos), of which the main image is used.
 * Most browsers can't show them: they become JPEG as they arrive, and are then handled like the images above.
 */
export const HEIC_IMAGE_TYPES = ['image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence'];
export const HEIC_EXTENSIONS = ['.heic', '.heif', '.heics', '.heifs'];

export type OfficeKind = 'word' | 'slides';

export const PDF_EXTENSION = '.pdf';
export const OFFICE_EXTENSIONS: Record<string, OfficeKind> = { '.docx': 'word', '.pptx': 'slides' };
export const DOCUMENT_EXTENSIONS = [
    PDF_EXTENSION,
    ...Object.keys(OFFICE_EXTENSIONS),
    '.txt',
    '.md',
    '.srt',
    '.vtt',
    '.csv',
];

const hasExtension = (name: string, extensions: string[]) => {
    const lowerName = name.toLowerCase();
    return extensions.some((extension) => lowerName.endsWith(extension));
};

/**
 * Whether a file is a HEIC or HEIF photo, by its media type, or by its name when its media type isn't known: many
 * systems don't know HEIC's, and give it none or the generic `application/octet-stream`.
 */
export const isHeicFile = (file: Pick<File, 'name' | 'type'>) =>
    HEIC_IMAGE_TYPES.includes(file.type) ||
    ((!file.type || file.type === 'application/octet-stream') && hasExtension(file.name, HEIC_EXTENSIONS));

export const getFileMode = (file: Pick<File, 'name' | 'type'>): Exclude<TranslateMode, 'text'> | undefined => {
    if (
        ACCEPTED_IMAGE_TYPES.includes(file.type) ||
        (!file.type && hasExtension(file.name, IMAGE_EXTENSIONS)) ||
        isHeicFile(file)
    ) {
        return 'image';
    }
    if (hasExtension(file.name, DOCUMENT_EXTENSIONS)) {
        return 'document';
    }
    return undefined;
};
