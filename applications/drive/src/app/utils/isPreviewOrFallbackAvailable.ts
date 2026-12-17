import { isHEIC, sanitizeMimeType } from '@proton/shared/lib/helpers/mimetype';
import { isPreviewAvailable } from '@proton/shared/lib/helpers/preview';

export function getStreamContainer(type?: string) {
    switch (sanitizeMimeType(type)) {
        case 'video/matroska':
        case 'video/x-matroska':
        case 'video/webm':
            return 'ebml';
        case 'video/mp4':
            return 'mp4';
        case 'video/quicktime':
            return 'quicktime';
    }
}

export const isDrivePreviewAvailable = (type?: string, size?: number, enableStreamPlayer = false) =>
    !!type && (isPreviewAvailable(type, size) || (enableStreamPlayer && !!getStreamContainer(type)));

export const isPreviewOrFallbackAvailable = (type?: string, size?: number, enableStreamPlayer = false) =>
    isDrivePreviewAvailable(type, size, enableStreamPlayer) || (!!type && isHEIC(type));
