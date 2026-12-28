import { SupportedMimeTypes } from '@proton/shared/lib/drive/constants';
import { splitExtension } from '@proton/shared/lib/helpers/file';
import { FALLBACK_MIME_TYPE, isHEIC, sanitizeMimeType } from '@proton/shared/lib/helpers/mimetype';
import { isPreviewAvailable } from '@proton/shared/lib/helpers/preview';

const STREAM_MIME_TYPES = new Map([
    ['mkv', SupportedMimeTypes.mkv],
    ['webm', SupportedMimeTypes.webm],
    ['mp4', SupportedMimeTypes.mp4v],
    // The stream player handles M4V as an MP4 container.
    ['m4v', SupportedMimeTypes.mp4v],
    ['mov', SupportedMimeTypes.qt],
]);

export function getStreamMimeType(type?: string, name?: string, revisionUid?: string) {
    if (revisionUid || !name || (type && sanitizeMimeType(type) !== FALLBACK_MIME_TYPE)) {
        return type;
    }

    const [, extension] = splitExtension(name);
    return STREAM_MIME_TYPES.get(extension.toLowerCase()) ?? type;
}

export function getStreamContainer(type?: string) {
    switch (sanitizeMimeType(type)) {
        case SupportedMimeTypes.mkv:
        case SupportedMimeTypes.mkvLegacy:
        case SupportedMimeTypes.webm:
            return 'ebml';
        case SupportedMimeTypes.mp4v:
            return 'mp4';
        case SupportedMimeTypes.qt:
            return 'quicktime';
    }
}

export const isDrivePreviewAvailable = (type?: string, size?: number, name?: string, enableStreamPlayer = false) => {
    const mimeType = getStreamMimeType(type, name);
    return !!mimeType && (isPreviewAvailable(mimeType, size) || (enableStreamPlayer && !!getStreamContainer(mimeType)));
};

export const isPreviewOrFallbackAvailable = (type?: string, size?: number, name?: string, enableStreamPlayer = false) =>
    isDrivePreviewAvailable(type, size, name, enableStreamPlayer) || (!!type && isHEIC(type));
