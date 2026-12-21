import { chooseTurn, isSideways, turnPointBack, turnRectBack } from './orientation';
import type { Point, Quad } from './quads';

const box = (x0: number, y0: number, x1: number, y1: number): Quad => [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
];

const drawSidewaysLine = (risesTo: 'left' | 'right') => {
    const [width, height] = [60, 200];
    const data = new Uint8ClampedArray(width * height * 4).fill(255);

    const ink = (x0: number, x1: number, y0: number, y1: number) => {
        for (let y = y0; y < y1; y++) {
            for (let x = x0; x < x1; x++) {
                data.set([20, 20, 20, 255], (y * width + x) * 4);
            }
        }
    };

    ink(25, 36, 20, 180);

    const [rising, falling] =
        risesTo === 'left'
            ? [
                  [15, 25],
                  [36, 41],
              ]
            : [
                  [36, 46],
                  [20, 25],
              ];

    for (let y = 20; y < 180; y += 20) {
        ink(rising[0], rising[1], y, y + 6);
    }

    for (let y = 30; y < 180; y += 60) {
        ink(falling[0], falling[1], y, y + 6);
    }

    return { pixels: { data, width, height }, quad: box(10, 10, 50, 190) };
};

describe('orientation', () => {
    it('takes an image for one lying on its side when most of its lines run up or down', () => {
        const across = box(0, 0, 100, 12);
        const upright = box(0, 0, 12, 100);
        expect(isSideways([], [upright, upright])).toBe(true);
        expect(isSideways([across], [upright, upright, upright])).toBe(true);
        expect(isSideways([across, across], [upright])).toBe(false);
        expect(isSideways([], [])).toBe(false);
    });

    it('turns clockwise text whose letters rise towards the left, and counter-clockwise the other way', () => {
        const left = drawSidewaysLine('left');
        expect(chooseTurn(left.pixels, [left.quad])).toBe(1);
        const right = drawSidewaysLine('right');
        expect(chooseTurn(right.pixels, [right.quad])).toBe(3);
    });

    it('turns clockwise when the letters tell nothing', () => {
        const { pixels, quad } = drawSidewaysLine('left');
        pixels.data.fill(255);
        expect(chooseTurn(pixels, [quad])).toBe(1);
    });

    it('finds the points and boxes of a turned image in the image before', () => {
        const turned = { width: 100, height: 200 };
        expect(turnPointBack([100, 0], 1, turned)).toEqual<Point>([0, 0]);
        expect(turnPointBack([0, 200], 1, turned)).toEqual<Point>([200, 100]);
        expect(turnPointBack([0, 200], 3, turned)).toEqual<Point>([0, 0]);
        expect(turnPointBack([100, 0], 3, turned)).toEqual<Point>([200, 100]);

        const rect = { x0: 0.1, y0: 0.2, x1: 0.3, y1: 0.6 };
        expect(turnRectBack(rect, 1)).toEqual({ x0: 0.2, y0: 0.7, x1: 0.6, y1: 0.9 });
        expect(turnRectBack(rect, 3)).toEqual({ x0: 0.4, y0: 0.1, x1: 0.8, y1: 0.3 });
    });
});
