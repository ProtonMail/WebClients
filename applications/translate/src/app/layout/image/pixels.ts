import type { Bounds, Quad } from './quads';
import { getAngle, getBounds, getHeight, getWidth, median, percentile } from './quads';

export type Rgb = [red: number, green: number, blue: number];

/** Pixels as red, green, blue, alpha, like `ImageData`. */
export interface Pixels {
    data: Uint8ClampedArray;
    width: number;
    height: number;
}

const getDistance = (a: ArrayLike<number>, b: Rgb, at = 0) =>
    Math.max(Math.abs(a[at] - b[0]), Math.abs(a[at + 1] - b[1]), Math.abs(a[at + 2] - b[2]));

const pick = ({ data }: Pixels, positions: ArrayLike<number>) => {
    const colors = new Uint8ClampedArray(positions.length * 3);
    for (let i = 0; i < positions.length; i++) {
        colors.set(data.subarray(positions[i] * 4, positions[i] * 4 + 3), i * 3);
    }
    return colors;
};

const getChannel = (colors: ArrayLike<number>, channel: number) => {
    const values = new Float64Array(colors.length / 3);
    for (let i = 0; i < values.length; i++) {
        values[i] = colors[i * 3 + channel];
    }
    return values;
};

export const getMedianColor = (colors: ArrayLike<number>): Rgb => [
    median(getChannel(colors, 0)),
    median(getChannel(colors, 1)),
    median(getChannel(colors, 2)),
];

const mapColor = (color: Rgb, change: (value: number, channel: number) => number): Rgb => [
    change(color[0], 0),
    change(color[1], 1),
    change(color[2], 2),
];

const getDistances = (colors: ArrayLike<number>, from: Rgb) => {
    const distances = new Float64Array(colors.length / 3);
    for (let i = 0; i < distances.length; i++) {
        distances[i] = getDistance(colors, from, i * 3);
    }
    return distances;
};

export interface Contrast {
    background: Rgb;
    distances: Float64Array;
    /** From this distance on, a pixel belongs to a letter. */
    limit: number;
    noise: number;
    isPlain: boolean;
}

export const getContrast = (colors: ArrayLike<number>, around: ArrayLike<number>): Contrast => {
    const background = getMedianColor(around);
    // A table border along one side doesn't count as noise.
    const noise = percentile(getDistances(around, background), 65);
    return {
        background,
        distances: getDistances(colors, background),
        limit: Math.max(26, noise * 1.3),
        noise,
        isPlain: noise < 18,
    };
};

export const parseColor = (color: string): Rgb | undefined => {
    const match = color.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
    return match ? [parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16)] : undefined;
};

/** Groups colours around five centres, starting from evenly spread brightness so that it always gives the same result. */
const groupColors = (colors: ArrayLike<number>) => {
    const count = colors.length / 3;
    const brightness = Float64Array.from(
        { length: count },
        (_, i) => colors[i * 3] + colors[i * 3 + 1] + colors[i * 3 + 2]
    );
    const order = Uint32Array.from({ length: count }, (_, i) => i).sort((a, b) => brightness[a] - brightness[b]);
    let centres = [0.02, 0.26, 0.5, 0.74, 0.98].map((share): Rgb => {
        const at = order[Math.min(count - 1, Math.floor(share * count))] * 3;
        return [colors[at], colors[at + 1], colors[at + 2]];
    });
    const groups = new Uint8Array(count);
    for (let round = 0; round < 12; round++) {
        const sums = centres.map(() => [0, 0, 0, 0]);
        for (let i = 0; i < count; i++) {
            const at = i * 3;
            let best = 0;
            let least = Infinity;
            centres.forEach((centre, index) => {
                const distance =
                    (colors[at] - centre[0]) ** 2 +
                    (colors[at + 1] - centre[1]) ** 2 +
                    (colors[at + 2] - centre[2]) ** 2;
                if (distance < least) {
                    least = distance;
                    best = index;
                }
            });
            groups[i] = best;
            sums[best][0] += colors[at];
            sums[best][1] += colors[at + 1];
            sums[best][2] += colors[at + 2];
            sums[best][3]++;
        }
        centres = centres.map((centre, index) => {
            const [red, green, blue, size] = sums[index];
            return size ? [red / size, green / size, blue / size] : centre;
        });
    }
    return { centres, groups };
};

/**
 * Lettering over a photo: its colour and which pixels have it. That colour is more common inside the box than around
 * it, and close to what the model said it is.
 */
const getLettering = (inside: ArrayLike<number>, around: ArrayLike<number>, said?: Rgb) => {
    const all = new Uint8ClampedArray(inside.length + around.length);
    all.set(inside);
    all.set(around, inside.length);
    const { centres, groups } = groupColors(all);
    const insideCount = inside.length / 3;
    const shares = centres.map(() => [0, 0]);
    groups.forEach((group, index) => {
        shares[group][index < insideCount ? 0 : 1]++;
    });
    const scores = centres.map((centre, index) => {
        const difference = shares[index][0] / insideCount - shares[index][1] / Math.max(1, groups.length - insideCount);
        const distance = said
            ? centre.reduce((sum, value, channel) => sum + Math.abs(value - said[channel]), 0) / 3
            : 0;
        return difference - distance / 128;
    });
    const color = centres[scores.indexOf(Math.max(...scores))];
    // Its softened edges too
    const isNear = centres.map((centre) => getDistance(centre, color) < 45);
    return { color, isLetter: Array.from(groups.subarray(0, insideCount), (group) => isNear[group]) };
};

const spread = (mask: Uint8Array<ArrayBuffer>, width: number, height: number, reach: number) => {
    const pass = (from: Uint8Array<ArrayBuffer>, length: number, lines: number, step: number, stride: number) => {
        const to = new Uint8Array(from.length);
        for (let line = 0; line < lines; line++) {
            let last = -Infinity;
            for (let i = 0; i < length + reach; i++) {
                if (i < length && from[line * stride + i * step]) {
                    last = i;
                }
                // `i - reach` is covered when a marked pixel lies within reach after or before it.
                if (i >= reach && last >= i - 2 * reach) {
                    to[line * stride + (i - reach) * step] = 1;
                }
            }
        }
        return to;
    };
    return pass(pass(mask, width, height, 1, width), height, width, width, 1);
};

const fillFromAround = (pixels: Pixels, mask: Uint8Array<ArrayBuffer>, area: Bounds) => {
    const width = area.x1 - area.x0;
    const height = area.y1 - area.y0;
    interface Level {
        width: number;
        height: number;
        colors: Float32Array;
        weights: Float32Array;
    }
    const first: Level = {
        width,
        height,
        colors: new Float32Array(width * height * 3),
        weights: new Float32Array(width * height),
    };
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const from = (area.y0 + y) * pixels.width + area.x0 + x;
            if (!mask[from]) {
                const to = y * width + x;
                first.weights[to] = 1;
                first.colors.set(pixels.data.subarray(from * 4, from * 4 + 3), to * 3);
            }
        }
    }

    const levels = [first];
    while (levels[levels.length - 1].width > 1 || levels[levels.length - 1].height > 1) {
        const fine = levels[levels.length - 1];
        const coarseWidth = (fine.width + 1) >> 1;
        const coarseHeight = (fine.height + 1) >> 1;
        const coarse: Level = {
            width: coarseWidth,
            height: coarseHeight,
            colors: new Float32Array(coarseWidth * coarseHeight * 3),
            weights: new Float32Array(coarseWidth * coarseHeight),
        };
        for (let y = 0; y < fine.height; y++) {
            for (let x = 0; x < fine.width; x++) {
                const from = y * fine.width + x;
                const to = (y >> 1) * coarse.width + (x >> 1);
                coarse.weights[to] += fine.weights[from];
                for (let channel = 0; channel < 3; channel++) {
                    coarse.colors[to * 3 + channel] += fine.colors[from * 3 + channel] * fine.weights[from];
                }
            }
        }
        coarse.weights.forEach((weight, index) => {
            if (weight) {
                for (let channel = 0; channel < 3; channel++) {
                    coarse.colors[index * 3 + channel] /= weight;
                }
                coarse.weights[index] = 1;
            }
        });
        levels.push(coarse);
    }

    for (let index = levels.length - 2; index >= 0; index--) {
        const fine = levels[index];
        const coarse = levels[index + 1];
        for (let y = 0; y < fine.height; y++) {
            for (let x = 0; x < fine.width; x++) {
                const to = y * fine.width + x;
                if (fine.weights[to]) {
                    continue;
                }
                const cx = Math.min(Math.max((x - 0.5) / 2, 0), coarse.width - 1);
                const cy = Math.min(Math.max((y - 0.5) / 2, 0), coarse.height - 1);
                const [x0, y0] = [Math.floor(cx), Math.floor(cy)];
                const [x1, y1] = [Math.min(x0 + 1, coarse.width - 1), Math.min(y0 + 1, coarse.height - 1)];
                const [fx, fy] = [cx - x0, cy - y0];
                for (let channel = 0; channel < 3; channel++) {
                    const at = (column: number, row: number) =>
                        coarse.colors[(row * coarse.width + column) * 3 + channel];
                    fine.colors[to * 3 + channel] =
                        (at(x0, y0) * (1 - fx) + at(x1, y0) * fx) * (1 - fy) +
                        (at(x0, y1) * (1 - fx) + at(x1, y1) * fx) * fy;
                }
                fine.weights[to] = 1;
            }
        }
    }

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const to = (area.y0 + y) * pixels.width + area.x0 + x;
            if (mask[to]) {
                pixels.data.set(first.colors.subarray((y * width + x) * 3, (y * width + x) * 3 + 3), to * 4);
            }
        }
    }
};

interface Erased {
    color: Rgb;
    isPlain: boolean;
}

export interface Erasable {
    cover: Quad;
    /** Colour of the lettering as the model sees it. */
    said?: Rgb;
}

/** Calls back with each pixel of a box, and its distance from the box's top edge. */
const forEachPixel = ({ width, height }: Pixels, quad: Quad, callback: (at: number, v: number) => void) => {
    const { x0, y0, x1, y1 } = getBounds(quad);
    const angle = getAngle(quad);
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const [boxWidth, boxHeight] = [getWidth(quad), getHeight(quad)];
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(height, Math.ceil(y1)); y++) {
        for (let x = Math.max(0, Math.floor(x0)); x < Math.min(width, Math.ceil(x1)); x++) {
            const u = (x - quad[0][0]) * cos + (y - quad[0][1]) * sin;
            const v = -(x - quad[0][0]) * sin + (y - quad[0][1]) * cos;
            if (u >= 0 && v >= 0 && u <= boxWidth && v <= boxHeight) {
                callback(y * width + x, v);
            }
        }
    }
};

/** Only the strongest pixels of thin, blurred letters show the real colour. Returns the percentile they start at. */
const getStrongest = (lineHeight: number) => {
    if (lineHeight > 75) {
        return 80;
    }
    return lineHeight > 45 ? 90 : 98;
};

/**
 * The rows of a box, from its top edge, that hold lettering of another line. A box is padded around its text, and the
 * padding of a large line can take in the bottom of the line above it or the top of the one below: ink that comes in
 * over the box's edge, apart from the ink through its middle. Accents and dots don't reach the edge.
 */
const getForeignRows = (pixels: Pixels, quad: Quad): [from: number, to: number][] => {
    const rows = Math.max(1, Math.ceil(getHeight(quad)));
    const positions: number[] = [];
    const rowOf: number[] = [];
    forEachPixel(pixels, quad, (at, v) => {
        positions.push(at);
        rowOf.push(Math.min(rows - 1, Math.floor(v)));
    });
    if (!positions.length) {
        return [];
    }
    const colors = pick(pixels, positions);
    const { distances, limit } = getContrast(colors, colors);
    const inked = new Uint32Array(rows);
    const all = new Uint32Array(rows);
    distances.forEach((distance, i) => {
        all[rowOf[i]] += 1;
        if (distance > limit) {
            inked[rowOf[i]] += 1;
        }
    });
    // Runs of rows with ink, which a single row without any doesn't break.
    const bands: [number, number][] = [];
    for (let row = 0; row < rows; row++) {
        if (inked[row] >= Math.max(2, all[row] * 0.01)) {
            const last = bands.at(-1);
            if (last && row - last[1] <= 2) {
                last[1] = row;
            } else {
                bands.push([row, row]);
            }
        }
    }
    const middle = rows / 2;
    const isForeign = ([from, to]: [number, number]) =>
        (from <= 1 || to >= rows - 2) && !(from <= middle && to >= middle);
    if (!bands.some(([from, to]) => from <= middle && to >= middle)) {
        // No lettering of its own to tell the other apart from.
        return [];
    }
    // Up to the box's edge, and over the faint edges of the letters, short of the next band.
    const pad = Math.max(2, rows * 0.05);
    return bands.flatMap((band, index) => {
        if (!isForeign(band)) {
            return [];
        }
        const [from, to] = band;
        return from <= 1
            ? [[0, Math.min(to + pad, (bands[index + 1]?.[0] ?? rows) - 1)]]
            : [[Math.max(from - pad, (bands[index - 1]?.[1] ?? -1) + 1), rows]];
    });
};

/**
 * `kept` is text that stays: the boxes around its neighbours may reach into it. Its own box may reach into them too,
 * and the lettering of theirs that it takes in is still erased with them.
 */
export const erase = (pixels: Pixels, lines: Erasable[], kept: Quad[], enlarged: number): Erased[] => {
    const original: Pixels = { ...pixels, data: pixels.data.slice() };
    const mask = new Uint8Array(pixels.width * pixels.height);
    const areas: Bounds[] = [];
    const isKept = new Uint8Array(pixels.width * pixels.height);
    kept.forEach((quad) => {
        const foreign = getForeignRows(pixels, quad);
        forEachPixel(pixels, quad, (at, v) => {
            if (!foreign.some(([from, to]) => v >= from && v <= to)) {
                isKept[at] = 1;
            }
        });
    });

    const erased = lines.map(({ cover, said }): Erased => {
        const lineHeight = Math.max(getHeight(cover), 4);
        const lineWidth = getWidth(cover);
        const angle = getAngle(cover);
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        const margin = lineHeight * 0.2;
        const rimWidth = Math.max(1.5, lineHeight * 0.06);
        const centre = [0, 1].map((axis) => cover.reduce((sum, point) => sum + point[axis], 0) / 4);
        const reachX = Math.abs((lineWidth / 2 + margin) * cos) + Math.abs((lineHeight / 2 + margin) * sin);
        const reachY = Math.abs((lineWidth / 2 + margin) * sin) + Math.abs((lineHeight / 2 + margin) * cos);
        const area = {
            x0: Math.max(0, Math.floor(centre[0] - reachX)),
            y0: Math.max(0, Math.floor(centre[1] - reachY)),
            x1: Math.min(pixels.width, Math.ceil(centre[0] + reachX) + 1),
            y1: Math.min(pixels.height, Math.ceil(centre[1] + reachY) + 1),
        };
        if (area.x1 <= area.x0 || area.y1 <= area.y0) {
            return { color: [0, 0, 0], isPlain: false };
        }

        const width = area.x1 - area.x0;
        const height = area.y1 - area.y0;
        const inside: number[] = [];
        const around: number[] = [];
        // The box is a little larger than its text, so its rim shows the background too.
        const rim: number[] = [];
        for (let y = area.y0; y < area.y1; y++) {
            for (let x = area.x0; x < area.x1; x++) {
                const u = Math.abs((x - centre[0]) * cos + (y - centre[1]) * sin) - lineWidth / 2;
                const v = Math.abs(-(x - centre[0]) * sin + (y - centre[1]) * cos) - lineHeight / 2;
                const at = y * pixels.width + x;
                if (isKept[at]) {
                    continue;
                }
                if (u <= 0.5 && v <= 0.5) {
                    inside.push(at);
                    if (u > -rimWidth || v > -rimWidth) {
                        rim.push(at);
                    }
                } else if (u <= margin && v <= margin) {
                    around.push(at);
                }
            }
        }
        if (!inside.length) {
            return { color: [0, 0, 0], isPlain: false };
        }

        const colors = pick(original, inside);
        const contrast = [around, rim]
            .flatMap((positions) => (positions.length >= 12 ? [getContrast(colors, pick(original, positions))] : []))
            .reduce((a, b) => (b.noise < a.noise ? b : a), {
                ...getContrast(colors, colors),
                noise: Infinity,
                isPlain: false,
            });
        const { background, distances, limit, isPlain } = contrast;
        const local = new Uint8Array(width * height);
        const toLocal = (at: number) =>
            (Math.floor(at / pixels.width) - area.y0) * width + (at % pixels.width) - area.x0;

        if (isPlain) {
            const originalHeight = lineHeight / enlarged;
            const ink = distances.filter((distance) => distance > limit);
            let color: Rgb = [255 - background[0], 255 - background[1], 255 - background[2]];
            if (ink.length) {
                const from = Math.max(limit, percentile(ink, getStrongest(originalHeight)));
                color = getMedianColor(
                    pick(
                        original,
                        inside.filter((_, index) => distances[index] >= from)
                    )
                );
            }
            if (originalHeight < 32) {
                // Strokes about as thin as a pixel never show it in full.
                const factor = 1 + Math.max((20 - originalHeight) / 18, (32 - originalHeight) / 60);
                color = mapColor(
                    color,
                    (value, channel) => background[channel] + (value - background[channel]) * factor
                );
            }
            // Only the letters and their edges: a filled box would show on paper that isn't quite even.
            inside.forEach((at, index) => {
                local[toLocal(at)] = distances[index] > Math.min(limit, 10) ? 1 : 0;
            });
            const covered = spread(local, width, height, Math.max(1, Math.round(lineHeight * 0.06)));
            for (const at of inside) {
                if (covered[toLocal(at)]) {
                    pixels.data.set(background, at * 4);
                }
            }
            return { color: mapColor(color, (value) => Math.min(Math.max(value, 0), 255)), isPlain };
        }

        const { color, isLetter } = getLettering(colors, pick(original, around.length >= 12 ? around : inside), said);
        inside.forEach((at, index) => {
            local[toLocal(at)] = isLetter[index] ? 1 : 0;
        });
        const covered = spread(local, width, height, Math.max(1, Math.round(lineHeight * 0.1)));
        const share = inside.filter((at) => covered[toLocal(at)]).length / inside.length;
        const isWhole = lineHeight / enlarged < 30 || share > 0.75;
        for (const at of isWhole ? inside : [...inside, ...around].filter((position) => covered[toLocal(position)])) {
            mask[at] = 1;
        }
        const reach = Math.ceil(lineHeight * 0.4) + 4;
        areas.push({
            x0: Math.max(0, area.x0 - reach),
            y0: Math.max(0, area.y0 - reach),
            x1: Math.min(pixels.width, area.x1 + reach),
            y1: Math.min(pixels.height, area.y1 + reach),
        });
        return { color, isPlain };
    });

    for (const area of areas) {
        fillFromAround(pixels, mask, area);
    }
    return erased;
};
