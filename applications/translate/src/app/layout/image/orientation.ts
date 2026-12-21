import { createCanvas } from './canvas';
import type { Pixels } from './pixels';
import type { Point, Quad } from './quads';
import { getBounds, mapQuad, median } from './quads';

/** Quarter turns clockwise: 1 clockwise, 3 counter-clockwise */
export type Turn = 1 | 3;

/** How much a pixel differs from the line's background to be ink, from 0 to 255. */
const INK_CONTRAST = 64;

/** Columns this full of ink, as a share of the fullest one, are the body of the letters. */
const BODY_SHARE = 0.5;

export const isSideways = (across: readonly Quad[], upright: readonly Quad[]) =>
    upright.length > 0 && upright.length > 2 * across.length;

const getLightness = (data: Uint8ClampedArray, at: number) => (data[at] + data[at + 1] + data[at + 2]) / 3;

/** Ink left and right of the body of a vertical line: ascenders on one side, descenders on the other */
const getInkBesideBody = ({ data, width, height }: Pixels, quad: Quad) => {
    const bounds = getBounds(quad);
    const x0 = Math.max(0, Math.floor(bounds.x0));
    const x1 = Math.min(width - 1, Math.ceil(bounds.x1));
    const y0 = Math.max(0, Math.floor(bounds.y0));
    const y1 = Math.min(height - 1, Math.ceil(bounds.y1));

    if (x1 <= x0 || y1 <= y0) {
        return { before: 0, after: 0 };
    }

    const lightness: number[] = [];

    for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
            lightness.push(getLightness(data, (y * width + x) * 4));
        }
    }

    // Letters cover less of a line's box than its background does.
    const background = median(lightness);
    const columns = Array.from({ length: x1 - x0 + 1 }, () => 0);

    for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
            if (Math.abs(getLightness(data, (y * width + x) * 4) - background) > INK_CONTRAST) {
                columns[x - x0]++;
            }
        }
    }

    const fullest = Math.max(...columns);

    if (!fullest) {
        return { before: 0, after: 0 };
    }

    const body = columns.flatMap((count, index) => (count >= fullest * BODY_SHARE ? [index] : []));
    const [start, end] = [body[0], body[body.length - 1]];
    const sum = (from: number, to: number) => columns.slice(from, to).reduce((total, count) => total + count, 0);

    return { before: sum(0, start), after: sum(end + 1, columns.length) };
};

/** The side with more ascenders is the top of the lines, clockwise when unclear */
export const chooseTurn = (pixels: Pixels, upright: readonly Quad[]): Turn => {
    let left = 0;
    let right = 0;

    for (const quad of upright) {
        const { before, after } = getInkBesideBody(pixels, quad);
        left += before;
        right += after;
    }

    return right > left ? 3 : 1;
};

export const getOtherTurn = (turn: Turn): Turn => (turn === 1 ? 3 : 1);

export const turnCanvas = (image: OffscreenCanvas, turn: Turn) => {
    const { canvas, context: ctx } = createCanvas(image.height, image.width);

    if (turn === 1) {
        ctx.translate(image.height, 0);
        ctx.rotate(Math.PI / 2);
    } else {
        ctx.translate(0, image.width);
        ctx.rotate(-Math.PI / 2);
    }

    ctx.drawImage(image, 0, 0);

    return canvas;
};

/** Where a point of the turned image lies in the image before */
export const turnPointBack = ([x, y]: Point, turn: Turn, turned: { width: number; height: number }): Point =>
    turn === 1 ? [y, turned.width - x] : [turned.height - y, x];

export const turnQuadBack = (quad: Quad, turn: Turn, turned: { width: number; height: number }): Quad =>
    mapQuad(quad, (point) => turnPointBack(point, turn, turned));

/** The same for a box given as shares of the image's width and height */
export const turnRectBack = (
    { x0, y0, x1, y1 }: { x0: number; y0: number; x1: number; y1: number },
    turn: Turn
): { x0: number; y0: number; x1: number; y1: number } =>
    turn === 1 ? { x0: y0, y0: 1 - x1, x1: y1, y1: 1 - x0 } : { x0: 1 - y1, y0: x0, x1: 1 - y0, y1: x1 };
