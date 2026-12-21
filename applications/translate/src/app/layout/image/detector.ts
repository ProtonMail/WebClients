import type { InferenceSession } from 'onnxruntime-web/wasm';
import { InferenceSession as Session, Tensor, env } from 'onnxruntime-web/wasm';

import { createCanvas } from './canvas';
import type { Point, Quad } from './quads';
import { getHeight, getWidth, median } from './quads';

/** A pixel this likely to be text belongs to a line, and a line this likely on average is kept. */
const PIXEL_THRESHOLD = 0.3;
const LINE_THRESHOLD = 0.5;
/** The model marks the core of a line. Its box grows by this share of area over perimeter. */
const GROWTH = 1.6;

/** Larger images go through the model in overlapping tiles: one pass over 9 megapixels needs 4 GB of memory. */
const MAX_SIDE = 2000;
const TILE = 1280;
const OVERLAP = 128;
/** Small print gets a second look, enlarged until its lines are this high. */
const GOOD_HEIGHT = 26;
const SMALL_HEIGHT = 18;

interface TextMap {
    data: Float32Array;
    width: number;
    height: number;
}

let session: Promise<InferenceSession> | undefined;

const getSession = () => {
    session ??= (async () => {
        // More threads need a cross-origin isolated page.
        env.wasm.numThreads = 1;
        const response = await fetch(new URL('../assets/text-detector.onnx', import.meta.url));
        if (!response.ok) {
            throw new Error('Text detector unavailable');
        }
        return Session.create(new Uint8Array(await response.arrayBuffer()), { executionProviders: ['wasm'] });
    })();
    session.catch(() => {
        session = undefined;
    });
    return session;
};

const draw = (
    source: CanvasImageSource,
    width: number,
    height: number,
    place: (ctx: OffscreenCanvasRenderingContext2D) => void
) => {
    const { context: ctx } = createCanvas(width, height);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    place(ctx);
    return ctx.getImageData(0, 0, width, height).data;
};

/** Runs the model on pixels whose sides are multiples of 32. */
const run = async (pixels: Uint8ClampedArray, width: number, height: number): Promise<Float32Array> => {
    const model = await getSession();
    const size = width * height;
    const input = new Float32Array(size * 3);
    for (let i = 0; i < size; i++) {
        // Blue, green, red, from -1 to 1
        input[i] = pixels[i * 4 + 2] / 127.5 - 1;
        input[i + size] = pixels[i * 4 + 1] / 127.5 - 1;
        input[i + size * 2] = pixels[i * 4] / 127.5 - 1;
    }
    const output = await model.run({ [model.inputNames[0]]: new Tensor('float32', input, [1, 3, height, width]) });
    return output[model.outputNames[0]].data as Float32Array;
};

/** The model reads small images best with their short side enlarged to this. */
const SHORT_SIDE = 736;

/**
 * The size an image of `width` × `height` goes through the model in one pass: its short side enlarged to
 * {@link SHORT_SIDE}, but its long side never past {@link MAX_SIDE}, so that one pass stays within the memory budget
 * that sets the tiles (MAX_SIDE squared, 4 megapixels). Without that, a 2000 × 90 strip became 16352 × 736, 12
 * megapixels. Sides are multiples of 32, rounded to the nearest, so a side can end up to 16 pixels past MAX_SIDE.
 */
export const getPassSize = (width: number, height: number): [number, number] => {
    const enlarge = Math.max(1, Math.min(SHORT_SIDE / Math.min(width, height), MAX_SIDE / Math.max(width, height)));
    const to32 = (side: number) => Math.max(32, Math.round((side * enlarge) / 32) * 32);
    return [to32(width), to32(height)];
};

const getTextMap = async (image: OffscreenCanvas, scale: number): Promise<TextMap> => {
    const width = Math.round(image.width * scale);
    const height = Math.round(image.height * scale);

    if (Math.max(width, height) <= MAX_SIDE) {
        const [w, h] = getPassSize(width, height);
        const pixels = draw(image, w, h, (ctx) => ctx.drawImage(image, 0, 0, w, h));
        return { data: await run(pixels, w, h), width: w, height: h };
    }

    const data = new Float32Array(width * height);
    const getStarts = (side: number) => {
        const starts: number[] = [];
        for (let start = 0; start < side - TILE; start += TILE - OVERLAP) {
            starts.push(start);
        }
        return [...starts, Math.max(side - TILE, 0)];
    };
    for (const y of getStarts(height)) {
        for (const x of getStarts(width)) {
            const pixels = draw(image, TILE, TILE, (ctx) => ctx.drawImage(image, -x, -y, width, height));
            const part = await run(pixels, TILE, TILE);
            // The rim of a tile sees cut-off letters: leave it to the neighbour.
            const top = y > 0 ? 16 : 0;
            const left = x > 0 ? 16 : 0;
            const bottom = Math.min(TILE - (y + TILE < height ? 16 : 0), height - y);
            const right = Math.min(TILE - (x + TILE < width ? 16 : 0), width - x);
            for (let row = top; row < bottom; row++) {
                for (let column = left; column < right; column++) {
                    const at = (y + row) * width + x + column;
                    data[at] = Math.max(data[at], part[row * TILE + column]);
                }
            }
        }
    }
    return { data, width, height };
};

const cross = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

const getHull = (points: Point[]): Point[] => {
    const ordered = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = (from: Point[]) => {
        const hull: Point[] = [];
        for (const point of from) {
            while (hull.length > 1 && cross(hull[hull.length - 2], hull[hull.length - 1], point) <= 0) {
                hull.pop();
            }
            hull.push(point);
        }
        return hull.slice(0, -1);
    };
    return [...half(ordered), ...half(ordered.reverse())];
};

interface TurnedBox {
    /** Centre, half sizes and direction. */
    x: number;
    y: number;
    u: number;
    v: number;
    cos: number;
    sin: number;
}

/** The smallest rectangle around a hull: one of its sides lies on a side of the hull. */
const getSmallestBox = (hull: Point[]): TurnedBox | undefined => {
    let best: (TurnedBox & { area: number }) | undefined;
    hull.forEach((from, index) => {
        const to = hull[(index + 1) % hull.length];
        const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
        if (!length) {
            return;
        }
        const cos = (to[0] - from[0]) / length;
        const sin = (to[1] - from[1]) / length;
        let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
        for (const [x, y] of hull) {
            const u = x * cos + y * sin;
            const v = -x * sin + y * cos;
            u0 = Math.min(u0, u);
            u1 = Math.max(u1, u);
            v0 = Math.min(v0, v);
            v1 = Math.max(v1, v);
        }
        const area = (u1 - u0) * (v1 - v0);
        if (!best || area < best.area) {
            const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
            best = { x: u * cos - v * sin, y: u * sin + v * cos, u: (u1 - u0) / 2, v: (v1 - v0) / 2, cos, sin, area };
        }
    });
    return best;
};

const getCorners = ({ x, y, u, v, cos, sin }: TurnedBox): Quad => {
    const corner = (a: number, b: number): Point => [x + a * u * cos - b * v * sin, y + a * u * sin + b * v * cos];
    const byX = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)].sort((a, b) => a[0] - b[0]);
    const [topLeft, bottomLeft] = byX.slice(0, 2).sort((a, b) => a[1] - b[1]);
    const [topRight, bottomRight] = byX.slice(2).sort((a, b) => a[1] - b[1]);
    return [topLeft, topRight, bottomRight, bottomLeft];
};

const getMeanInside = ({ data, width, height }: TextMap, box: TurnedBox) => {
    const reachX = Math.abs(box.u * box.cos) + Math.abs(box.v * box.sin);
    const reachY = Math.abs(box.u * box.sin) + Math.abs(box.v * box.cos);
    let sum = 0;
    let count = 0;
    for (let y = Math.max(0, Math.floor(box.y - reachY)); y <= Math.min(height - 1, Math.ceil(box.y + reachY)); y++) {
        for (
            let x = Math.max(0, Math.floor(box.x - reachX));
            x <= Math.min(width - 1, Math.ceil(box.x + reachX));
            x++
        ) {
            const u = (x - box.x) * box.cos + (y - box.y) * box.sin;
            const v = -(x - box.x) * box.sin + (y - box.y) * box.cos;
            if (Math.abs(u) <= box.u + 0.5 && Math.abs(v) <= box.v + 0.5) {
                sum += data[y * width + x];
                count++;
            }
        }
    }
    return count ? sum / count : 0;
};

const getBoxes = (map: TextMap, imageWidth: number, imageHeight: number): Quad[] => {
    const { data, width, height } = map;
    const isText = (x: number, y: number) => x >= 0 && y >= 0 && data[y * width + x] > PIXEL_THRESHOLD;
    // Close one-pixel gaps between the letters of a line.
    const open = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            open[y * width + x] = isText(x, y) || isText(x - 1, y) || isText(x, y - 1) || isText(x - 1, y - 1) ? 1 : 0;
        }
    }

    const quads: Quad[] = [];
    const stack: number[] = [];
    for (let start = 0; start < open.length; start++) {
        if (!open[start]) {
            continue;
        }
        // The outermost pixels of each row are enough for the hull.
        const rows = new Map<number, [number, number]>();
        stack.push(start);
        open[start] = 0;
        while (stack.length) {
            const at = stack.pop()!;
            const x = at % width;
            const y = (at - x) / width;
            const row = rows.get(y);
            rows.set(y, row ? [Math.min(row[0], x), Math.max(row[1], x)] : [x, x]);
            for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
                for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
                    const next = ny * width + nx;
                    if (open[next]) {
                        open[next] = 0;
                        stack.push(next);
                    }
                }
            }
        }
        const box = getSmallestBox(
            getHull(
                [...rows].flatMap(([y, [x0, x1]]): Point[] => [
                    [x0, y],
                    [x1, y],
                ])
            )
        );
        if (!box || Math.min(box.u, box.v) * 2 < 3 || getMeanInside(map, box) < LINE_THRESHOLD) {
            continue;
        }
        const grow = (GROWTH * box.u * box.v) / (box.u + box.v);
        const corners = getCorners({ ...box, u: box.u + grow, v: box.v + grow });
        const place = ([x, y]: Point): Point => [
            Math.min(Math.max((x / width) * imageWidth, 0), imageWidth - 1),
            Math.min(Math.max((y / height) * imageHeight, 0), imageHeight - 1),
        ];
        const quad: Quad = [place(corners[0]), place(corners[1]), place(corners[2]), place(corners[3])];
        if (getWidth(quad) > 3 && getHeight(quad) > 3) {
            quads.push(quad);
        }
    }
    return quads;
};

export interface FoundText {
    across: Quad[];
    /** Lines that run up or down, as in an image lying on its side */
    upright: Quad[];
}

export const findText = async (image: OffscreenCanvas): Promise<FoundText> => {
    const fit = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
    let quads = getBoxes(await getTextMap(image, fit), image.width, image.height);

    if (quads.length) {
        const usual = median(quads.map(getHeight));
        const scale = Math.min(GOOD_HEIGHT / usual, 2.5, Math.sqrt(16e6 / image.width / image.height));
        if (usual * fit < SMALL_HEIGHT && scale > fit * 1.2) {
            quads = getBoxes(await getTextMap(image, scale), image.width, image.height);
        }
    }

    return {
        across: quads.filter((quad) => getHeight(quad) < 1.6 * getWidth(quad) && getHeight(quad) >= 5),
        upright: quads.filter((quad) => getHeight(quad) >= 1.6 * getWidth(quad) && getWidth(quad) >= 5),
    };
};
