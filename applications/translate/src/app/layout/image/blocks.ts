import { createCanvas } from './canvas';
import type { Face, Lettering } from './face';
import { getFace } from './face';
import type { Pixels, Rgb } from './pixels';
import { getContrast, getMedianColor } from './pixels';
import type { Bounds, Line, Point, Quad } from './quads';
import { getAngle, getBounds, getHeight, getLocalBounds, getWidth, median, percentile, toLocal } from './quads';
import { hasDenseScript } from './text';

type Alignment = 'left' | 'center' | 'right';
const ALIGNMENTS: Alignment[] = ['left', 'center', 'right'];

/** Lengths are in pixels, in a frame turned by `angle`. */
export interface Block extends Lettering {
    lines: Line[];
    translation: string;
    align: Alignment;
    /** Colour as the model sees it. */
    said?: Rgb;
    angle: number;
    box: Bounds;
    lineHeight: number;
    pitch: number;
    size: number;
    finalSize: number;
    color: Rgb;
    rows: string[];
    room: { left: number; right: number };
}

export const createBlock = (
    block: Pick<Block, 'lines' | 'translation'> & Partial<Pick<Block, 'bold' | 'serif' | 'italic' | 'align' | 'said'>>
): Block => ({
    bold: false,
    serif: false,
    italic: false,
    align: 'left',
    angle: 0,
    box: { x0: 0, y0: 0, x1: 0, y1: 0 },
    lineHeight: 0,
    pitch: 0,
    size: 0,
    finalSize: 0,
    color: [0, 0, 0],
    rows: [],
    room: { left: 0, right: 0 },
    ...block,
});

export const cutOut = (image: OffscreenCanvas, quad: Quad, height: number) => {
    const scale = height / Math.max(getHeight(quad), 1);
    const width = Math.max(8, Math.round(getWidth(quad) * scale));
    const { canvas, context: ctx } = createCanvas(width, height);
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    ctx.scale(scale, scale);
    ctx.rotate(-getAngle(quad));
    ctx.translate(-quad[0][0], -quad[0][1]);
    const { x0, y0, x1, y1 } = getBounds(quad);
    const [left, top] = [Math.max(0, Math.floor(x0) - 2), Math.max(0, Math.floor(y0) - 2)];
    const right = Math.min(image.width, Math.ceil(x1) + 2);
    const bottom = Math.min(image.height, Math.ceil(y1) + 2);
    if (right > left && bottom > top) {
        ctx.drawImage(image, left, top, right - left, bottom - top, left, top, right - left, bottom - top);
    }
    return { canvas, ctx };
};

/**
 * Clears the lettering of the lines above and below from a line's ink. A box is padded around its text, and takes in
 * the bottom of the line above it or the top of the one below: strokes that come in over its top or bottom edge and
 * stop short of its middle, such as a descender. Measured with the line, they would make its letters look taller.
 */
export const dropForeignInk = (isInk: Uint8Array<ArrayBuffer>, width: number, height: number) => {
    const middle = Math.floor(height / 2);
    const seen = new Uint8Array(width * height);
    for (let start = 0; start < isInk.length; start++) {
        if (!isInk[start] || seen[start]) {
            continue;
        }
        // One stroke: the ink connected to this pixel, sideways or diagonally
        const stroke = [start];
        seen[start] = 1;
        let [top, bottom] = [height, -1];
        for (let i = 0; i < stroke.length; i++) {
            const at = stroke[i];
            const [x, y] = [at % width, Math.floor(at / width)];
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
            for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
                for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
                    const next = ny * width + nx;
                    if (isInk[next] && !seen[next]) {
                        seen[next] = 1;
                        stroke.push(next);
                    }
                }
            }
        }
        if ((top === 0 || bottom === height - 1) && (bottom < middle || top > middle)) {
            stroke.forEach((at) => {
                isInk[at] = 0;
            });
        }
    }
};

/**
 * From the detector's loose box to the exact one: finds the lettering in it and lays the same text, set in the
 * matching font, over it. That gives the size and the baseline. Icons beside the text are left out, and so is a first
 * word in another colour that the translation keeps, such as the code of a dish: both stay in the image.
 */
export const settle = (image: OffscreenCanvas, line: Line, face: Face, block: Block) => {
    const { quad } = line;
    const boxHeight = getHeight(quad);
    const scale = Math.min(Math.max(boxHeight, 32), 96) / boxHeight;
    const { canvas, ctx } = cutOut(image, quad, Math.round(boxHeight * scale));
    const { width, height } = canvas;
    const rgba = ctx.getImageData(0, 0, width, height).data;

    const colors = new Uint8ClampedArray(width * height * 3);
    for (let i = 0; i < width * height; i++) {
        colors.set(rgba.subarray(i * 4, i * 4 + 3), i * 3);
    }
    const edge = Math.max(1, Math.round(height * 0.06)) * width * 3;
    const edges = new Uint8ClampedArray(edge * 2);
    edges.set(colors.subarray(0, edge));
    edges.set(colors.subarray(colors.length - edge), edge);
    const { distances, limit, isPlain } = getContrast(colors, edges);

    const place = (exact: Bounds, size: number, coverFrom = 0, coverTo = width) => {
        const angle = getAngle(quad);
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        const toImage = (x: number, y: number): Point => [
            quad[0][0] + (x * cos - y * sin) / scale,
            quad[0][1] + (x * sin + y * cos) / scale,
        ];
        const getQuad = (x0: number, y0: number, x1: number, y1: number): Quad => [
            toImage(x0, y0),
            toImage(x1, y0),
            toImage(x1, y1),
            toImage(x0, y1),
        ];
        line.quad = getQuad(exact.x0, exact.y0, exact.x1, exact.y1);
        line.cover = getQuad(coverFrom, 0, coverTo, height);
        line.size = size / scale;
    };

    let ink = face.getInk(line.text);
    // The detector's usual margins, for when the lettering can't be told from what is behind it
    const loose = { x0: 0.17 * height, y0: 0.14 * height, x1: width - 0.17 * height, y1: 0.86 * height };
    const placeLoosely = () => {
        const space = loose.y1 - loose.y0;
        const byWidth = ink.right > ink.left ? (loose.x1 - loose.x0) / (ink.right - ink.left) : height;
        place(loose, Math.min(Math.max(byWidth, space * 0.7), space * 1.15));
    };
    if (!isPlain || ink.right <= ink.left || ink.bottom <= ink.top) {
        placeLoosely();
        return;
    }

    // Letters, without single stray pixels
    const isInk = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            let count = 0;
            for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
                for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
                    count += distances[ny * width + nx] > limit ? 1 : 0;
                }
            }
            isInk[y * width + x] = count >= 5 ? 1 : 0;
        }
    }
    if (!hasDenseScript(line.text)) {
        // Only where that leaves letters of the line's shape: an accent at the edge is no other line's.
        const getMisfit = (mask: Uint8Array<ArrayBuffer>) => {
            let [left, right, top, bottom] = [width, -1, height, -1];
            for (let at = 0; at < mask.length; at++) {
                if (mask[at]) {
                    const [x, y] = [at % width, Math.floor(at / width)];
                    [left, right] = [Math.min(left, x), Math.max(right, x)];
                    [top, bottom] = [Math.min(top, y), Math.max(bottom, y)];
                }
            }
            const expected = (ink.right - ink.left) / (ink.bottom - ink.top);
            return right < left ? Infinity : Math.abs(Math.log((right - left + 1) / (bottom - top + 1) / expected));
        };
        const before = isInk.slice();
        dropForeignInk(isInk, width, height);
        if (getMisfit(isInk) >= getMisfit(before)) {
            isInk.set(before);
        }
    }
    const columns: number[] = [];
    for (let x = 0; x < width; x++) {
        for (let y = 0; y < height; y++) {
            if (isInk[y * width + x]) {
                columns.push(x);
                break;
            }
        }
    }
    const getRows = (from: number, to: number) => {
        const rows: number[] = [];
        for (let y = 0; y < height; y++) {
            let count = 0;
            for (let x = from; x <= to; x++) {
                count += isInk[y * width + x];
            }
            if (count >= Math.max(1, (to - from) * 0.003)) {
                rows.push(y);
            }
        }
        return rows;
    };
    const all = getRows(0, width - 1);
    if (columns.length <= 2 || all.length <= 2 || all[all.length - 1] - all[0] <= height * 0.2) {
        placeLoosely();
        return;
    }

    const first = columns[0];
    const last = columns[columns.length - 1];
    /** Chinese, Japanese and Korean letters have gaps of their own. */
    const widest = height * (hasDenseScript(line.text) ? 0.6 : 0.14);
    const gaps = columns.flatMap((x, i) => (i + 1 < columns.length && columns[i + 1] - x > widest ? [i] : []));
    const getShade = (from: number, to: number) => {
        const shades: number[] = [];
        for (let y = 0; y < height; y++) {
            for (let x = from; x <= to; x++) {
                if (isInk[y * width + x]) {
                    const at = (y * width + x) * 3;
                    shades.push(colors[at], colors[at + 1], colors[at + 2]);
                }
            }
        }
        return getMedianColor(shades);
    };
    const getRange = (color: Rgb) => Math.max(...color) - Math.min(...color);
    const hasOtherColorBefore = (gap: number, from = first) => {
        const before = getShade(from, columns[gap]);
        const after = getShade(columns[gap + 1], last);
        return (
            Math.max(...before.map((value, i) => Math.abs(value - after[i]))) > 60 ||
            Math.abs(getRange(before) - getRange(after)) > 28
        );
    };

    let starts = [first];
    const ends = [last];
    if (gaps.length) {
        if (columns[gaps[0]] - first < height * 1.2) {
            starts.push(columns[gaps[0] + 1]);
        }
        const lastGap = gaps[gaps.length - 1];
        if (last - columns[lastGap + 1] < height * 1.2) {
            ends.push(columns[lastGap]);
        }
    }

    const space = line.text.indexOf(' ');
    if (gaps.length && space > 0) {
        const firstWord = line.text.slice(0, space);
        const getShare = (text: string) =>
            (face.getLength(text) / Math.max(face.getLength(line.text), 0.01)) * (last - first);
        const guess = first + getShare(`${firstWord} `);
        const gap = gaps.reduce((a, b) =>
            Math.abs(columns[b + 1] - guess) < Math.abs(columns[a + 1] - guess) ? b : a
        );
        const firstWordWidth = getShare(firstWord);
        const firstPieceWidth = columns[gaps[0]] - first + 1;
        if (
            Math.abs(columns[gap + 1] - guess) < height * 0.6 &&
            block.lines.length === 1 &&
            block.translation.startsWith(`${firstWord} `) &&
            hasOtherColorBefore(gap, gap !== gaps[0] && hasOtherColorBefore(gaps[0]) ? columns[gaps[0] + 1] : first)
        ) {
            line.text = line.text.slice(space + 1).trim();
            block.translation = block.translation.slice(space + 1).trim();
            ink = face.getInk(line.text);
            starts = [columns[gap + 1]];
        }
        if (
            starts.length > 1 &&
            !line.hasBullet &&
            firstPieceWidth > firstWordWidth * 0.65 &&
            firstPieceWidth < firstWordWidth * 1.5
        ) {
            // That is the first word, not an icon.
            starts = [first];
        }
    }
    // Something in another colour in front is an icon, unless the text fits much worse without it.
    const advantage = starts.length > 1 && hasOtherColorBefore(gaps[0]) ? -0.15 : 0.12;
    if (line.hasBullet && starts.length > 1 && columns[gaps[0]] - first < height * 0.5) {
        starts = starts.slice(1);
    }

    let best: (Bounds & { misfit: number }) | undefined;
    for (const from of starts) {
        for (const to of ends) {
            const rows = to - from < 2 ? [] : getRows(from, to);
            if (rows.length < 3) {
                continue;
            }
            const [top, bottom] = [rows[0], rows[rows.length - 1]];
            const expected = (ink.right - ink.left) / (ink.bottom - ink.top);
            const misfit = Math.abs(Math.log((to - from + 1) / (bottom - top + 1) / expected));
            if (!best || misfit < best.misfit - advantage) {
                best = { x0: from, y0: top, x1: to + 1, y1: bottom + 1, misfit };
            }
        }
    }
    if (!best) {
        placeLoosely();
        return;
    }

    const byHeight = (best.y1 - best.y0) / (ink.bottom - ink.top);
    const byWidth = (best.x1 - best.x0) / (ink.right - ink.left);
    const size = Math.min(Math.max(byWidth, byHeight * 0.88), byHeight * 1.1);
    const baseline = best.y1 - ink.bottom * byHeight;
    place(
        { x0: best.x0, y0: baseline - face.ascent * size, x1: best.x1, y1: baseline + face.descent * size },
        size,
        best.x0 > first ? best.x0 - 0.12 * height : 0,
        best.x1 - 1 < last ? best.x1 + 0.12 * height : width
    );
};

export const measure = (block: Block) => {
    const angle = median(block.lines.map((line) => getAngle(line.quad)));
    block.angle = Math.abs(angle) < 0.012 ? 0 : angle;
    const boxes = block.lines.map((line) => getLocalBounds(line, block.angle));
    block.box = getBounds(block.lines.flatMap((line) => toLocal(line.quad, block.angle)));
    block.size = median(block.lines.map((line) => line.size));
    block.lineHeight = median(boxes.map((box) => box.y1 - box.y0));
    const middles = boxes.map((box) => (box.y0 + box.y1) / 2).sort((a, b) => a - b);
    block.pitch = middles.length > 1 ? median(middles.slice(1).map((y, i) => y - middles[i])) : block.size * 1.2;
};

/**
 * The model's word on left, centred or right is sometimes wrong. Where edges line up, between the lines of a block or
 * with the lines just above and below, they decide.
 */
export const straighten = (blocks: Block[]) => {
    const angle = median(blocks.map((block) => block.angle));
    const edges = blocks.map((block) =>
        block.lines.map((line) => {
            const { x0, y0, x1, y1 } = getLocalBounds(line, angle);
            return { sides: [x0, (x0 + x1) / 2, x1], y: (y0 + y1) / 2 };
        })
    );
    blocks.forEach((block, index) => {
        const said = ALIGNMENTS.indexOf(block.align);
        const isClose = (a: number, b: number, side: number) =>
            Math.abs(a - b) < block.lineHeight * (side === 1 ? 0.45 : 0.3);
        const own = edges[index];
        let votes: number[];
        if (own.length > 1) {
            votes = [0, 1, 2].map((side) => {
                const usual = median(own.map(({ sides }) => sides[side]));
                return own.filter(({ sides }) => isClose(sides[side], usual, side)).length;
            });
            if (Math.max(...votes) <= votes[said]) {
                return;
            }
        } else {
            const [{ sides, y }] = own;
            const near = edges
                .filter((_, other) => other !== index)
                .flat()
                .filter((other) => {
                    const distance = Math.abs(other.y - y);
                    return distance > block.lineHeight * 0.5 && distance < block.lineHeight * 3.5;
                });
            votes = [0, 1, 2].map(
                (side) => near.filter((other) => isClose(other.sides[side], sides[side], side)).length
            );
            if (votes[said] || Math.max(...votes) < (said === 0 ? 2 : 1)) {
                return;
            }
        }
        const most = Math.max(...votes);
        // Centred lines of about the same length line up at their edges too.
        block.align = said !== 0 && votes[1] === most ? 'center' : ALIGNMENTS[votes.indexOf(most)];
    });
};

const getLength = (block: Block) => block.lines.reduce((sum, line) => sum + line.text.length, 0);

/**
 * Lines of one size in one image rarely differ in typeface, and their colour differs in hue, not slightly in depth.
 * Where the model or the measurement strays, the others of that size decide.
 */
export const agree = (blocks: Block[]) => {
    const before = blocks.map(({ color }) => color);
    const getRange = (color: Rgb) => Math.max(...color) - Math.min(...color);
    blocks.forEach((block, index) => {
        const near = blocks.flatMap((other, i) => (Math.abs(other.size - block.size) < block.size * 0.15 ? [i] : []));
        if (near.length < 4) {
            return;
        }
        // In a short text, one line in italics may well be meant.
        const [few, similar] = near.length < 12 ? [0.1, 30] : [0.25, 60];
        for (const style of ['serif', 'italic'] as const) {
            const total = near.reduce((sum, i) => sum + getLength(blocks[i]), 0);
            const share =
                near.reduce((sum, i) => sum + (blocks[i][style] ? getLength(blocks[i]) : 0), 0) / Math.max(total, 1);
            if (share <= few || share >= 1 - few) {
                block[style] = share > 0.5;
            }
        }
        const greys = near.filter(
            (i) =>
                getRange(before[i]) < 40 &&
                before[i].every((value, channel) => Math.abs(value - before[index][channel]) < similar)
        );
        if (getRange(before[index]) < 40 && greys.length >= 4) {
            block.color = getMedianColor(greys.flatMap((i) => before[i]));
        }
    });
};

const getBrightness = ([red, green, blue]: ArrayLike<number> & Iterable<number>) =>
    red * 0.3 + green * 0.59 + blue * 0.11;

export const makeVisible = (block: Block, { data, width, height }: Pixels) => {
    const { x0, y0, x1, y1 } = block.box;
    const [cos, sin] = [Math.cos(block.angle), Math.sin(block.angle)];
    const samples: number[] = [];
    for (let row = 0; row < 8; row++) {
        for (let column = 0; column < 24; column++) {
            const x = x0 + ((x1 - x0) * column) / 23;
            const y = y0 + ((y1 - y0) * row) / 7;
            const px = Math.min(Math.max(Math.round(x * cos - y * sin), 0), width - 1);
            const py = Math.min(Math.max(Math.round(x * sin + y * cos), 0), height - 1);
            const at = (py * width + px) * 4;
            samples.push(getBrightness([data[at], data[at + 1], data[at + 2]]));
        }
    }
    const behind = median(samples);
    const standsOut = (color: Rgb) => Math.abs(getBrightness(color) - behind) >= 60;
    if (!standsOut(block.color)) {
        const contrasting: Rgb = behind < 128 ? [255, 255, 255] : [25, 25, 25];
        block.color = block.said && standsOut(block.said) ? block.said : contrasting;
    }
};

/** Two texts that could grow towards each other share the gap between them. */
export const getRoom = (block: Block, blocks: Block[], { data, width, height }: Pixels): Block['room'] => {
    const { x0, y0, x1, y1 } = block.box;
    const lineHeight = (y1 - y0) / block.lines.length;
    const [cos, sin] = [Math.cos(block.angle), Math.sin(block.angle)];
    const others = blocks
        .filter((other) => other !== block)
        .flatMap(({ lines, align }) => lines.map((line) => ({ box: getLocalBounds(line, block.angle), align })))
        .filter(({ box }) => box.y0 < y1 && box.y1 > y0);
    const count = 4 * block.lines.length;
    const ys = Array.from({ length: count }, (_, i) => y0 + (y1 - y0) * (0.05 + (0.9 * i) / (count - 1)));

    const getColors = (x: number) => {
        const colors: number[] = [];
        for (const y of ys) {
            const px = Math.round(x * cos - y * sin);
            const py = Math.round(x * sin + y * cos);
            if (px < 2 || py < 2 || px >= width - 2 || py >= height - 2) {
                return undefined;
            }
            const at = (py * width + px) * 4;
            colors.push(data[at], data[at + 1], data[at + 2]);
        }
        return colors;
    };

    const grow = (sign: 1 | -1, edge: number) => {
        const isInTheWay = (x: number) =>
            others.some(({ box, align }) => {
                const gap = sign > 0 ? box.x0 - edge : edge - box.x1;
                const growsTowards = align !== (sign > 0 ? 'left' : 'right');
                const distance = Math.max(lineHeight * 0.5, growsTowards ? gap / 2 : 0);
                return x > box.x0 - distance && x < box.x1 + distance;
            });
        const start: number[] = [];
        for (let step = 1; step <= Math.max(3, Math.floor(lineHeight * 0.3)); step++) {
            start.push(...(getColors(edge + sign * step) ?? []));
        }
        if (!start.length) {
            return 0;
        }
        const { background, distances } = getContrast(start, start);
        const limit = Math.max(5, 3 * percentile(distances, 80));
        const most = Math.floor((x1 - x0) * 1.5 + lineHeight);
        // Three columns at a time, so that the noise of a photo doesn't look like an edge
        const recent: number[][] = [];
        let reach = 0;
        while (reach < most) {
            const x = edge + sign * (reach + 1);
            const colors = getColors(x);
            if (!colors || isInTheWay(x)) {
                break;
            }
            recent.push(colors);
            if (recent.length > 3) {
                recent.shift();
            }
            const isDifferent = (_: number, i: number) =>
                background.some((value, channel) => {
                    const sum = recent.reduce((total, column) => total + column[i * 3 + channel], 0);
                    return Math.abs(sum / recent.length - value) > limit;
                });
            if (ys.filter(isDifferent).length >= count * 0.5) {
                break;
            }
            reach++;
        }
        return Math.max(0, reach - lineHeight * 0.3);
    };
    return { left: grow(-1, x0), right: grow(1, x1) };
};

export const getBlockFace = (block: Block, language: string) => getFace(block, language);
