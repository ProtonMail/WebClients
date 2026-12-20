import type { Outline } from './outlines';
import { getExtent, getInk, merge, place, removeDot, subtract } from './outlines';

const createBox = (x0: number, y0: number, x1: number, y1: number): Outline => [
    [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
    ],
];
const STEM = createBox(0, 0, 100, 500);
const DOT = createBox(0, 600, 100, 700);

describe('outlines', () => {
    it('finds the accent of a letter', () => {
        expect(subtract([...STEM, ...DOT], STEM)).toEqual(DOT);
        expect(subtract(STEM, STEM)).toBeUndefined();
        expect(subtract([...createBox(0, 0, 90, 500), ...DOT], STEM)).toBeUndefined();
    });

    it('takes the dot off an i', () => {
        expect(removeDot([...STEM, ...DOT])).toEqual(STEM);
        expect(removeDot(STEM)).toBeUndefined();
    });

    it('scales and moves shapes', () => {
        expect(getExtent(place(DOT, [0.5, 2], 10, -100))).toEqual({ x0: 10, y0: 1100, x1: 60, y1: 1300 });
    });

    it('lets merged shapes run in one direction, so that no holes appear where they overlap', () => {
        const overlapping = createBox(0, 400, 100, 600);
        const reversed = overlapping.map((contour) => contour.toReversed());
        expect(getInk(merge(STEM, overlapping))).toBe(getInk(STEM) + getInk(overlapping));
        expect(getInk(merge(STEM, reversed))).toBe(getInk(STEM) + getInk(overlapping));
    });

    it('keeps curves when it turns them around', () => {
        const curved: Outline = [
            [
                [0, 0],
                [0, 50, 50, 100, 100, 100],
                [100, 0],
            ],
        ];
        const [, turned] = merge(createBox(0, 0, 10, 10), curved);
        expect(turned).toEqual([
            [100, 0],
            [100, 100],
            [50, 100, 0, 50, 0, 0],
        ]);
    });
});
