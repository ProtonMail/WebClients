import { isHEIC, sanitizeMimeType } from '@proton/shared/lib/helpers/mimetype';
import { isPreviewAvailable } from '@proton/shared/lib/helpers/preview';

export const isMatroskaVideo = (type?: string) => /^video\/(x-)?matroska$/i.test(sanitizeMimeType(type) || '');

export const isDrivePreviewAvailable = (type?: string, size?: number, enableStreamPlayer = false) =>
    !!type && (isPreviewAvailable(type, size) || (enableStreamPlayer && isMatroskaVideo(type)));

export const isPreviewOrFallbackAvailable = (type?: string, size?: number, enableStreamPlayer = false) =>
    isDrivePreviewAvailable(type, size, enableStreamPlayer) || (!!type && isHEIC(type));
