/** Positions are "as seen": in points from the top left corner of the page the way it is displayed, rotation included. */
export interface Rect {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}
export const rect = (x0: number, y0: number, x1: number, y1: number): Rect => ({ x0, y0, x1, y1 });
export const width = (r: Rect) => r.x1 - r.x0;
export const height = (r: Rect) => r.y1 - r.y0;
export const area = (r: Rect) => Math.max(width(r), 0) * Math.max(height(r), 0);
export const join = (a: Rect, b: Rect) =>
    rect(Math.min(a.x0, b.x0), Math.min(a.y0, b.y0), Math.max(a.x1, b.x1), Math.max(a.y1, b.y1));
export const overlap = (a: Rect, b: Rect) =>
    rect(Math.max(a.x0, b.x0), Math.max(a.y0, b.y0), Math.min(a.x1, b.x1), Math.min(a.y1, b.y1));
export const contains = (a: Rect, b: Rect, d = 0) =>
    a.x0 - d <= b.x0 && a.y0 - d <= b.y0 && a.x1 + d >= b.x1 && a.y1 + d >= b.y1;

export type Matrix = [number, number, number, number, number, number];
/** First a, then b. */
export const mul = (a: Matrix, b: Matrix): Matrix => [
    a[0] * b[0] + a[1] * b[2],
    a[0] * b[1] + a[1] * b[3],
    a[2] * b[0] + a[3] * b[2],
    a[2] * b[1] + a[3] * b[3],
    a[4] * b[0] + a[5] * b[2] + b[4],
    a[4] * b[1] + a[5] * b[3] + b[5],
];
export function inverse([a, b, c, d, e, f]: Matrix): Matrix {
    const k = a * d - b * c;
    return [d / k, -b / k, -c / k, a / k, (c * f - d * e) / k, (b * e - a * f) / k];
}
export const apply = (m: Matrix, x: number, y: number): [number, number] => [
    m[0] * x + m[2] * y + m[4],
    m[1] * x + m[3] * y + m[5],
];
export function box(m: Matrix, l: number, b: number, r: number, t: number): Rect {
    const p = [apply(m, l, b), apply(m, l, t), apply(m, r, b), apply(m, r, t)],
        xs = p.map((q) => q[0]),
        ys = p.map((q) => q[1]);
    return rect(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
}
