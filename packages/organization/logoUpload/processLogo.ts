import { c } from 'ttag';

const LOGO_SIZE = 128;
const MAX_LOGO_BYTES = 30 * 1024;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_LOGO_TYPES = ['image/jpeg', 'image/png'];

// iOS Safari caps the canvas area at about 16.7 million pixels
const MAX_INTERMEDIATE_SIZE = 2048;
const JPEG_QUALITIES = [0.99, 0.9, 0.8, 0.7, 0.6, 0.5];

export class LogoValidationError extends Error {}

export interface ProcessedLogo {
    image: string;
    size: number;
}

export const getDataUrlByteSize = (dataUrl: string) => {
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    const padding = base64.match(/=+$/)?.[0].length ?? 0;
    return (base64.length * 3) / 4 - padding;
};

/**
 * Halving one step at a time keeps the downscaled logo sharp, as a single large drawImage step aliases
 */
export const getDownscaleSizes = (size: number, target = LOGO_SIZE) => {
    const sizes: number[] = [];
    for (let next = Math.floor(size / 2); next > target; next = Math.floor(next / 2)) {
        if (next <= MAX_INTERMEDIATE_SIZE) {
            sizes.push(next);
        }
    }
    return [...sizes, target];
};

const getIncorrectTypeMessage = () => c('Error').t`Incorrect file type. Upload a file in PNG or JPEG format.`;

const drawLogo = (image: HTMLImageElement) =>
    getDownscaleSizes(image.naturalWidth).reduce<CanvasImageSource>((source, size) => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');
        if (!context) {
            throw new Error('Canvas 2D context unavailable');
        }
        context.imageSmoothingQuality = 'high';
        if (size === LOGO_SIZE) {
            context.fillStyle = '#FFFFFF';
            context.fillRect(0, 0, size, size);
        }
        context.drawImage(source, 0, 0, size, size);
        return canvas;
    }, image) as HTMLCanvasElement;

const encodeLogo = (canvas: HTMLCanvasElement, mimeType: string) => {
    if (mimeType === 'image/png') {
        const png = canvas.toDataURL('image/png');
        if (getDataUrlByteSize(png) <= MAX_LOGO_BYTES) {
            return png;
        }
    }

    for (const quality of JPEG_QUALITIES) {
        const jpeg = canvas.toDataURL('image/jpeg', quality);
        if (getDataUrlByteSize(jpeg) <= MAX_LOGO_BYTES) {
            return jpeg;
        }
    }

    throw new Error('Logo is still too large after compression');
};

/**
 * Turns any square PNG or JPEG into a 128x128 image of at most 30 KB, the limits enforced by the API
 */
export const processLogo = async (file: File): Promise<ProcessedLogo> => {
    if (!ALLOWED_LOGO_TYPES.includes(file.type)) {
        throw new LogoValidationError(getIncorrectTypeMessage());
    }

    if (file.size > MAX_UPLOAD_BYTES) {
        throw new LogoValidationError(c('Error').t`File too large. Your logo must be 10 MB or smaller.`);
    }

    const url = URL.createObjectURL(file);
    try {
        const image = new Image();
        image.src = url;
        try {
            await image.decode();
        } catch {
            throw new LogoValidationError(getIncorrectTypeMessage());
        }

        if (image.naturalWidth !== image.naturalHeight) {
            throw new LogoValidationError(c('Error').t`Please upload a square logo`);
        }

        const dataUrl = encodeLogo(drawLogo(image), file.type);
        return { image: dataUrl, size: getDataUrlByteSize(dataUrl) };
    } finally {
        URL.revokeObjectURL(url);
    }
};
