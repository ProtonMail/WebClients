/**
 * Geometry of text lines in an image. A line sits in a rectangle that may be turned, given by its corners as seen when
 * reading: top left, top right, bottom right, bottom left.
 */
export type Point = readonly [x: number, y: number];
export type Quad = readonly [Point, Point, Point, Point];

export interface Line {
    text: string;
    /** First the detector's loose box, after `settle` the exact box of the line. */
    quad: Quad;
    cover?: Quad;
    /** Font size in pixels, once known. */
    size: number;
    hasBullet: boolean;
}

export interface Bounds {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}

/** A price, number or code such as "S1" keeps its place and its lettering. */
export const NUMBER =
    /^(?:[\p{Nd}.,:%\s–—+±≈~*/×x()€$£¥₩₽-]+|[A-Z]{1,3}\s?\p{Nd}{1,3}[.:]?|[\p{Nd}.,\s]+(?:EUR|USD|CHF|GBP|Kč|zł|kr|лв|Ft|lei)\.?)$/u;

const distance = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const getHeight = ([tl, tr, br, bl]: Quad) => (distance(tl, bl) + distance(tr, br)) / 2;
export const getWidth = ([tl, tr, br, bl]: Quad) => (distance(tl, tr) + distance(bl, br)) / 2;
export const getAngle = ([tl, tr, br, bl]: Quad) =>
    Math.atan2(tr[1] - tl[1] + br[1] - bl[1], tr[0] - tl[0] + br[0] - bl[0]);
export const mapQuad = ([tl, tr, br, bl]: Quad, move: (point: Point) => Point): Quad => [
    move(tl),
    move(tr),
    move(br),
    move(bl),
];

export const getBounds = (points: readonly Point[]): Bounds => {
    const bounds = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const [x, y] of points) {
        bounds.x0 = Math.min(bounds.x0, x);
        bounds.y0 = Math.min(bounds.y0, y);
        bounds.x1 = Math.max(bounds.x1, x);
        bounds.y1 = Math.max(bounds.y1, y);
    }
    return bounds;
};

export const toLocal = (quad: Quad, angle: number): Quad => {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const turn = ([x, y]: Point): Point => [x * cos + y * sin, -x * sin + y * cos];
    return [turn(quad[0]), turn(quad[1]), turn(quad[2]), turn(quad[3])];
};

export const getLocalBounds = (line: Line, angle: number) => getBounds(toLocal(line.quad, angle));

const sorted = (values: ArrayLike<number>) => Float64Array.from(values).sort();

export const median = (values: ArrayLike<number>) => {
    const all = sorted(values);
    const middle = all.length >> 1;
    return all.length % 2 ? all[middle] : (all[middle - 1] + all[middle]) / 2;
};

export const percentile = (values: ArrayLike<number>, percent: number, lower = false) => {
    const all = sorted(values);
    const at = ((all.length - 1) * percent) / 100;
    const below = Math.floor(at);
    return lower || below === all.length - 1 ? all[below] : all[below] + (all[below + 1] - all[below]) * (at - below);
};

/** A paragraph is never in two clusters, so requests can be split between them. */
export const getClusters = (lines: Line[]): Line[][] => {
    if (!lines.length) {
        return [];
    }
    const angle = median(lines.map((line) => getAngle(line.quad)));
    const boxes = lines.map((line) => getLocalBounds(line, angle));
    const heights = boxes.map((box) => box.y1 - box.y0);
    const group = lines.map((_, index) => index);
    const getRoot = (index: number) => {
        while (group[index] !== index) {
            index = group[index];
        }
        return index;
    };

    boxes.forEach((a, i) => {
        for (let j = i + 1; j < boxes.length; j++) {
            const b = boxes[j];
            const low = Math.min(heights[i], heights[j]);
            if (
                Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1) < low * 0.7 &&
                Math.max(a.x0, b.x0) < Math.min(a.x1, b.x1) &&
                Math.max(heights[i], heights[j]) < low * 1.8
            ) {
                group[getRoot(j)] = getRoot(i);
            }
        }
    });

    const clusters = new Map<number, number[]>();
    const topDown = lines.map((_, index) => index);
    topDown.sort((i, j) => boxes[i].y0 + boxes[i].y1 - boxes[j].y0 - boxes[j].y1);
    for (const index of topDown) {
        const root = getRoot(index);
        clusters.set(root, [...(clusters.get(root) ?? []), index]);
    }

    const rowHeight = median(heights) * 2;
    return [...clusters.values()]
        .map((members) => ({
            members,
            row: Math.round(Math.min(...members.map((index) => boxes[index].y0)) / rowHeight),
            x: Math.min(...members.map((index) => boxes[index].x0)),
        }))
        .sort((a, b) => a.row - b.row || a.x - b.x)
        .map(({ members }) => members.map((index) => lines[index]));
};

/** Pieces of one printed line that the detector gave as two boxes become one again. */
export const joinRows = (lines: Line[]): Line[] => {
    const joined: Line[] = [];
    for (const line of lines) {
        const last = joined.at(-1);
        if (last) {
            const angle = getAngle(last.quad);
            const a = getLocalBounds(last, angle);
            const b = getLocalBounds(line, angle);
            const [low, high] = [getHeight(last.quad), getHeight(line.quad)].sort((x, y) => x - y);
            const gap = b.x0 - a.x1;
            if (
                Math.abs(a.y0 + a.y1 - b.y0 - b.y1) / 2 < low * 0.35 &&
                high < low * 1.3 &&
                gap > -0.5 * low &&
                gap < low * 0.8
            ) {
                joined[joined.length - 1] = {
                    ...last,
                    text: `${last.text} ${line.text}`,
                    quad: [last.quad[0], line.quad[1], line.quad[2], last.quad[3]],
                };
                continue;
            }
        }
        joined.push(line);
    }
    return joined;
};

export const areApart = (lines: Line[]): boolean => {
    const angle = median(lines.map((line) => getAngle(line.quad)));
    const boxes = lines.map((line) => getLocalBounds(line, angle)).sort((a, b) => a.y0 + a.y1 - b.y0 - b.y1);
    const heights = boxes.map((box) => box.y1 - box.y0);
    if (Math.max(...heights) > 1.6 * Math.min(...heights)) {
        return true;
    }
    return boxes.slice(1).some((below, index) => {
        const above = boxes[index];
        const low = Math.min(heights[index], heights[index + 1]);
        const shared = Math.min(above.y1, below.y1) - Math.max(above.y0, below.y0);
        return shared > low * 0.5 || below.y0 - above.y1 > 1.6 * low;
    });
};

/** Lines that each have a number or price of their own beside them are entries of a list, not one text. */
export const areListed = (lines: Line[], all: Line[]): boolean => {
    const angle = median(lines.map((line) => getAngle(line.quad)));
    const boxes = all.map((line) => ({ line, box: getLocalBounds(line, angle) }));
    const count = lines.filter((line) => {
        const own = getLocalBounds(line, angle);
        const beside = boxes
            .filter(
                ({ box }) =>
                    box.x0 > own.x1 - 2 && Math.abs(box.y0 + box.y1 - own.y0 - own.y1) / 2 < (own.y1 - own.y0) * 0.5
            )
            .sort((a, b) => a.box.x0 - b.box.x0)[0];
        return beside !== undefined && NUMBER.test(beside.line.text);
    }).length;
    return count >= 2 && count >= lines.length * 0.6;
};
