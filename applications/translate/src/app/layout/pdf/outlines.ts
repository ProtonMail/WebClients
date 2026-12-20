import { DrawFuncs } from 'harfbuzzjs';

import type { FontFile } from './fonts';
import type { Pdfium } from './pdfium';

/** Ends of lines (x, y) and curves (two control points, x, y), in thousandths of the font size. The first is the start. */
export type Contour = number[][];
export type Outline = Contour[];

export interface Extent {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}

const enum Segment {
    Line = 0,
    Curve = 1,
    Move = 2,
}

/** A letter's shape in a font of an open page. Undefined if the font has none. */
export const readOutline = ({ f, out, float }: Pdfium, font: number, char: string): Outline | undefined => {
    const path = f.FPDFFont_GetGlyphPath(font, char.codePointAt(0)!, 1);
    const count = path ? f.FPDFGlyphPath_CountGlyphSegments(path) : 0;
    const outline: Outline = [];
    let curve: number[] = [];
    for (let index = 0; index < count; index++) {
        const segment = f.FPDFGlyphPath_GetGlyphPathSegment(path, index);
        f.FPDFPathSegment_GetPoint(segment, out, out + 4);
        const point = [float(0) * 1000, float(1) * 1000];
        const type: Segment = f.FPDFPathSegment_GetType(segment);
        if (type === Segment.Move) {
            outline.push([point]);
        } else if (type === Segment.Line) {
            outline.at(-1)?.push(point);
        } else {
            curve.push(...point);
            if (curve.length === 6) {
                outline.at(-1)?.push(curve);
                curve = [];
            }
        }
    }
    return outline.some((contour) => contour.length > 2) ? outline.filter((contour) => contour.length > 2) : undefined;
};

export const place = (outline: Outline, [scaleX, scaleY]: [number, number], dx: number, dy: number): Outline =>
    outline.map((contour) =>
        contour.map((points) => points.map((value, index) => (index % 2 ? value * scaleY + dy : value * scaleX + dx)))
    );

/** Notes what HarfBuzz draws. One is enough: each takes up places in HarfBuzz's table of functions. */
const createPen = () => {
    let outline: Outline = [];
    let [x, y] = [0, 0];
    const add = (...points: number[]) => {
        outline.at(-1)!.push(points);
        [x, y] = points.slice(-2);
    };
    const functions = new DrawFuncs();
    functions.setMoveToFunc((startX, startY) => {
        outline.push([]);
        add(startX, startY);
    });
    functions.setLineToFunc((endX, endY) => add(endX, endY));
    functions.setCubicToFunc((ax, ay, bx, by, endX, endY) => add(ax, ay, bx, by, endX, endY));
    // Fonts in PDFs have only curves with two control points.
    functions.setQuadraticToFunc((cx, cy, endX, endY) => {
        const [ax, ay] = [x + ((cx - x) * 2) / 3, y + ((cy - y) * 2) / 3];
        add(ax, ay, endX + ((cx - endX) * 2) / 3, endY + ((cy - endY) * 2) / 3, endX, endY);
    });
    return ({ shaper }: FontFile, glyph: number) => {
        outline = [];
        shaper.drawGlyph(glyph, functions);
        return outline;
    };
};
let draw: ReturnType<typeof createPen> | undefined;

export const getBundledOutline = (font: FontFile, char: string): Outline | undefined => {
    const code = char.codePointAt(0)!;
    const glyph = font.known.has(code) ? font.shaper.nominalGlyph(code) : undefined;
    if (glyph === undefined) {
        return undefined;
    }
    draw ??= createPen();
    const scale = 1000 / font.face.upem;
    return place(draw(font, glyph), [scale, scale], 0, 0);
};

/** The box around a shape. Curves have points where they are highest and widest, so their ends are enough. */
export const getExtent = (outline: Outline): Extent => {
    const ends = outline.flat().map((points) => points.slice(-2));
    const [xs, ys] = [ends.map(([x]) => x), ends.map(([, y]) => y)];
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};

/** Twice the area inside, negative if the line runs clockwise */
const getArea = (contour: Contour) => {
    const ends = contour.map((points) => points.slice(-2));
    return ends.reduce((sum, [x, y], index) => {
        const [nextX, nextY] = ends[(index + 1) % ends.length];
        return sum + x * nextY - nextX * y;
    }, 0);
};

/** How much of its place a letter fills. It tells light fonts from bold ones. */
export const getInk = (outline: Outline) => Math.abs(outline.reduce((sum, contour) => sum + getArea(contour), 0)) / 2;

const isClockwise = (outline: Outline) =>
    outline.map(getArea).reduce((most, area) => (Math.abs(area) > Math.abs(most) ? area : most), 0) < 0;

const reverse = (contour: Contour): Contour => {
    const ends = contour.map((points) => points.slice(-2));
    return contour.map((_, index) => {
        if (!index) {
            return ends[ends.length - 1];
        }
        const line = contour[contour.length - index];
        const end = ends[contour.length - index - 1];
        return line.length === 2 ? end : [...line.slice(2, 4), ...line.slice(0, 2), ...end];
    });
};

/** Puts two shapes into one. Were their lines to run in opposite directions, there would be a hole where they overlap. */
export const merge = (outline: Outline, other: Outline): Outline => [
    ...outline,
    ...(isClockwise(outline) === isClockwise(other) ? other : other.map(reverse)),
];

const isSame = (a: Contour, b: Contour) =>
    a.length === b.length &&
    a.every((points, index) => {
        const [x, y] = points.slice(-2);
        const [otherX, otherY] = b[index].slice(-2);
        return Math.abs(x - otherX) < 3 && Math.abs(y - otherY) < 3;
    });

/** What a letter has more than the one it is based on: its accent. Undefined if it isn't drawn as the two. */
export const subtract = (outline: Outline, base: Outline): Outline | undefined => {
    const rest = outline.filter((contour) => !base.some((other) => isSame(contour, other)));
    return rest.length && rest.length === outline.length - base.length ? rest : undefined;
};

/** An i or j without its dot. Undefined if the dot isn't a shape of its own. */
export const removeDot = (outline: Outline): Outline | undefined => {
    const { y0, y1 } = getExtent(outline);
    const rest = outline.filter((contour) => getExtent([contour]).y0 < y0 + (y1 - y0) * 0.6);
    return rest.length && rest.length < outline.length ? rest : undefined;
};
