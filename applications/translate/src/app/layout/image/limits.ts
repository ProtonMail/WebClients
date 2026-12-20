/**
 * Apart from `translateImage.ts` so that the page can know them without loading the image code, which only the worker
 * needs.
 */

export const MAX_SIDE = 4096;
/** Lines per sheet, then per sheet of lines that have to be read again. */
export const SHEET_SIZES = [32, 10, 3];
/** Lines grouped and translated in one request. */
export const MAX_LINES = 48;
export const TRANSLATE_ROUNDS = 3;
/**
 * Lines of text one image may have. Every line costs requests (see {@link getMaxImageRequests}), so a crafted image with
 * thousands of them would use up the user's allowance. Assumed for legitimate images: a dense printed page, scanned,
 * in two columns of about 75 lines each, is 150 lines; tables split rows into cells, which the detector finds one by
 * one, so up to about three times that. Above this, the image is refused with a `tooMuchText` error.
 */
export const MAX_IMAGE_LINES = 500;

/**
 * The most requests an image of `lines` lines can take: every sheet size reading what is left, then every part of
 * lines translated in {@link TRANSLATE_ROUNDS} rounds, then one request for labels. Two neighbouring parts hold more
 * than MAX_LINES lines together, so there are at most 2 × lines / (MAX_LINES + 1) + 1 parts. For 500 lines: 233
 * requests to read, 63 to translate and 1 for labels, 297 in all.
 */
export const getMaxImageRequests = (lines = MAX_IMAGE_LINES) => {
    const reading = SHEET_SIZES.reduce((sum, size) => sum + Math.ceil(lines / size), 0);
    const parts = Math.floor((2 * lines) / (MAX_LINES + 1)) + 1;
    return reading + parts * TRANSLATE_ROUNDS + 1;
};
