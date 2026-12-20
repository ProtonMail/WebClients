import type { Rect } from './geometry';

/** What is painted on the page, and could be behind text or over it */
export interface Cover {
    rect: Rect;
    order: number;
    /** Its colour, for a filled rectangle: nothing where it can be more than one, as a picture or a gradient */
    color?: number;
    /** Hides what lies under it: opaque, and wholly filling its box */
    isOpaque: boolean;
}

/** How far a letter may stick out of a shape and still count as on it or under it */
export const COVER_MARGIN = 0.5;

/** Cells across and down the page: a letter is checked only against the shapes over its cell. */
const GRID = 32;

/**
 * Shapes in all cells together, and shapes checked for all letters, a page may cost. A crafted page can hold hundreds of
 * thousands of shapes over the same letters. These caps are an assumption, chosen to stay well under a second (at tens
 * of nanoseconds a check) while far above what a page of text, tables and charts needs. Past them, the page is
 * translated as a picture.
 */
const MAX_ENTRIES = 1_000_000;
const MAX_CHECKS = 10_000_000;

/** The shapes of a page, found by where they lie. Built when first asked. */
export class Covers {
    private cells: Cover[][] | undefined;

    private x0 = 0;

    private y0 = 0;

    private cellWidth = 1;

    private cellHeight = 1;

    private checks = 0;

    constructor(private readonly all: Cover[]) {}

    private cellOf(value: number, start: number, size: number) {
        const at = Math.floor((value - start) / size);
        return Number.isFinite(at) ? Math.min(Math.max(at, 0), GRID - 1) : 0;
    }

    /** Puts each shape in every cell its box (with the margin) reaches; false when they are too many. */
    private build() {
        const usable = this.all.filter(({ rect }) => [rect.x0, rect.y0, rect.x1, rect.y1].every(Number.isFinite));
        this.cells = Array.from({ length: GRID * GRID }, () => []);
        if (!usable.length) {
            return true;
        }
        // A loop, not `Math.min(...all)`: a page can have more shapes than a call can take arguments.
        let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
        for (const { rect } of usable) {
            [x0, y0, x1, y1] = [
                Math.min(x0, rect.x0),
                Math.min(y0, rect.y0),
                Math.max(x1, rect.x1),
                Math.max(y1, rect.y1),
            ];
        }
        this.x0 = x0 - COVER_MARGIN;
        this.y0 = y0 - COVER_MARGIN;
        x1 += COVER_MARGIN;
        y1 += COVER_MARGIN;
        this.cellWidth = Math.max((x1 - this.x0) / GRID, Number.MIN_VALUE);
        this.cellHeight = Math.max((y1 - this.y0) / GRID, Number.MIN_VALUE);
        let entries = 0;
        for (const cover of usable) {
            const { rect } = cover;
            const [left, right] = [rect.x0 - COVER_MARGIN, rect.x1 + COVER_MARGIN].map((x) =>
                this.cellOf(x, this.x0, this.cellWidth)
            );
            const [bottom, top] = [rect.y0 - COVER_MARGIN, rect.y1 + COVER_MARGIN].map((y) =>
                this.cellOf(y, this.y0, this.cellHeight)
            );
            entries += (right! - left! + 1) * (top! - bottom! + 1);
            if (entries > MAX_ENTRIES) {
                return false;
            }
            for (let row = bottom!; row <= top!; row++) {
                for (let column = left!; column <= right!; column++) {
                    this.cells[row * GRID + column]!.push(cover);
                }
            }
        }
        return true;
    }

    /**
     * The shapes that may hold a letter: those over the cell of its lower left corner, which a shape holding it reaches.
     * Undefined once the page has cost more than it may.
     */
    near(letter: Rect): Cover[] | undefined {
        if (!this.cells && !this.build()) {
            this.checks = Infinity;
        }
        if (this.checks > MAX_CHECKS) {
            return undefined;
        }
        const column = this.cellOf(letter.x0, this.x0, this.cellWidth);
        const row = this.cellOf(letter.y0, this.y0, this.cellHeight);
        const found = this.cells![row * GRID + column]!;
        this.checks += found.length;
        return this.checks > MAX_CHECKS ? undefined : found;
    }
}
