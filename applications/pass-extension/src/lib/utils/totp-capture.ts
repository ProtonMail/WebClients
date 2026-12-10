import browser from '@proton/pass/lib/globals/browser';
import { parseOTPValue } from '@proton/pass/lib/otp/otp';
import type { MaybeNull } from '@proton/pass/types/utils';
import type { TotpCaptureResult } from '@proton/pass/types/worker/otp';
import { logger } from '@proton/pass/utils/logger';

/** Not `isTotpUri`: that one matches any `otpauth://`, hotp included. */
const TOTP_URI = /^otpauth:\/\/totp\//i;

const loadImage = (src: string): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Failed to load capture'));
        img.src = src;
    });

/** Full resolution on purpose: downscaling loses the module grid of the
 * small QR codes most 2FA setup pages render. */
const decodeQRCode = async (dataURL: string): Promise<MaybeNull<string>> => {
    const { default: jsQR } = await import(/* webpackChunkName: "jsqr" */ 'jsqr');
    const img = await loadImage(dataURL);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: false });
    if (!ctx) throw new Error('Failed to get canvas context');

    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    ctx.drawImage(img, 0, 0);

    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(data, width, height)?.data ?? null;
};

/** Scans the active tab's visible area for a TOTP QR code. Throws when the
 * capture itself fails, so the caller can tell "could not look" apart from
 * "no QR code here" and "a QR code, but not a 2FA one". */
export const captureTotpFromPage = async (): Promise<TotpCaptureResult> => {
    /* `undefined` targets the current window, which the popup floats over. */
    const dataURL = await browser.tabs.captureVisibleTab(undefined, { format: 'png' });
    if (!dataURL) throw new Error('Failed to capture the current tab');

    const qrCode = await decodeQRCode(dataURL).catch((err) => {
        logger.warn('[TOTP::capture] QR decoding failed', err);
        return null;
    });

    if (!qrCode) return { type: 'no-qr' };

    /** Gate on the URI before parsing: an hotp URI survives `parseOTPValue`
     * either as-is or, with no counter, silently rebuilt as a totp one. */
    if (!TOTP_URI.test(qrCode.trim())) return { type: 'not-totp' };

    /* Empty for a URI we cannot build a TOTP out of (no or invalid secret). */
    const totpUri = parseOTPValue(qrCode);
    return totpUri ? { type: 'totp', totpUri } : { type: 'not-totp' };
};
