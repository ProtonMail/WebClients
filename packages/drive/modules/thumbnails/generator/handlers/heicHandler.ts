import type { ThumbnailType } from '@protontech/drive-sdk';

import { SupportedMimeTypes } from '@proton/shared/lib/drive/constants';
import { FALLBACK_MIME_TYPE, getFileExtension, sanitizeMimeType } from '@proton/shared/lib/helpers/mimetype';

import { UnsupportedFormatError } from '../thumbnailError';
import { BaseHandler } from './baseHandler';
import type { ThumbnailGenerationResult } from './interfaces';
import { getImageFromFile } from './utils/getImageFromFile';

// Image sequences (burst, animated HEIC) are included: the decoder renders their primary image.
const HEIC_MIME_TYPES = new Set<string>([
    SupportedMimeTypes.heic,
    SupportedMimeTypes.heif,
    SupportedMimeTypes.heics,
    SupportedMimeTypes.heifs,
]);

const HEIC_EXTENSIONS = new Set(['heic', 'heif', 'heics', 'heifs']);

function isHEICFile(mimeType: string, fileName: string): boolean {
    const normalizedMimeType = sanitizeMimeType(mimeType);
    if (HEIC_MIME_TYPES.has(normalizedMimeType)) {
        return true;
    }
    // Browsers and OS pickers give files they don't recognize an empty or generic MIME type, which
    // sanitizes to the fallback. The upload keeps it as it is, so the file extension is the only
    // hint left that the file is HEIC.
    if (normalizedMimeType !== FALLBACK_MIME_TYPE) {
        return false;
    }
    const extension = fileName.includes('.') ? getFileExtension(fileName)?.toLowerCase() : undefined;
    return !!extension && HEIC_EXTENSIONS.has(extension);
}

async function heicToBlob(heicFile: File | Blob): Promise<Blob> {
    const { heicTo } = await import(
        /* webpackMode: "lazy" */
        /* webpackChunkName: "heic-to-js" */
        'heic-to/csp'
    );

    const image = await heicTo({
        blob: heicFile,
        type: 'image/jpeg',
        quality: 1,
    });
    return image;
}

export class HeicHandler extends BaseHandler {
    readonly handlerName = 'HeicHandler';

    canHandle(mimeType: string, fileName: string = ''): boolean {
        return isHEICFile(mimeType, fileName);
    }

    async generate(
        content: Blob,
        fileName: string,
        fileSize: number,
        mimeType: SupportedMimeTypes.webp | SupportedMimeTypes.jpg,
        thumbnailTypes: ThumbnailType[],
        originalMimeType: string,
        debug: boolean = false
    ): Promise<ThumbnailGenerationResult> {
        const perf = this.createPerformanceTracker(debug);

        let blob: Blob;
        try {
            perf.start('heicConversion');
            blob = await heicToBlob(content);
            perf.end('heicConversion');
        } catch (error) {
            // HEIC conversion can fail for corrupted files or unsupported HEIC variants
            throw new UnsupportedFormatError('HEIC format', {
                context: {
                    stage: 'HEIC conversion',
                    fileSize: fileSize,
                },
                cause: error instanceof Error ? error : undefined,
            });
        }

        // Errors after the conversion keep their own type (corrupted, canvas, encoding,
        // thumbnail size…) so the metrics show the stage that really failed.
        perf.start('imageDecoding');
        const img = await getImageFromFile(blob);
        perf.end('imageDecoding');

        const thumbnails = await this.generateThumbnailsFromImage({
            fileSize,
            img,
            mimeType,
            thumbnailTypes,
            originalMimeType,
            perf,
        });

        return {
            thumbnails,
            performance: perf.getResults(),
        };
    }
}
