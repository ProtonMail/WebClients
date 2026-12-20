import { erase } from './pixels';
import type { Quad } from './quads';

const box = (x0: number, y0: number, x1: number, y1: number): Quad => [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
];

describe('erase', () => {
    it('paints lettering over, but not the text beside it that stays', () => {
        const [width, height] = [200, 80];
        const data = new Uint8ClampedArray(width * height * 4).fill(255);
        const fill = ([[x0, y0], , [x1, y1]]: Quad) => {
            for (let y = y0; y < y1; y++) {
                for (let x = x0; x < x1; x += 4) {
                    data.set([0, 0, 0, 255], (y * width + x) * 4);
                }
            }
        };
        const isDark = (x: number, y: number) => data[(y * width + x) * 4] < 128;
        const price = box(120, 10, 180, 30);
        fill(price);
        fill(box(20, 34, 180, 52));

        // The box around the changed line is loose and reaches into the price above it.
        const [{ color, isPlain }] = erase({ data, width, height }, [{ cover: box(10, 24, 190, 60) }], [price], 1);

        expect(isPlain).toBe(true);
        expect(Math.max(...color)).toBeLessThan(60);
        expect(isDark(20, 40)).toBe(false);
        expect(isDark(120, 28)).toBe(true);
    });

    it('erases the bottom of a line that the padded box of large text staying below it takes in', () => {
        const [width, height] = [200, 140];
        const data = new Uint8ClampedArray(width * height * 4).fill(255);
        const fill = ([[x0, y0], , [x1, y1]]: Quad) => {
            for (let y = y0; y < y1; y++) {
                for (let x = x0; x < x1; x += 4) {
                    data.set([0, 0, 0, 255], (y * width + x) * 4);
                }
            }
        };
        const isDark = (x: number, y: number) => data[(y * width + x) * 4] < 128;
        // A word of the sign, and the price under it, whose box starts well above its digits.
        fill(box(20, 20, 180, 50));
        fill(box(30, 66, 170, 110));
        const price = box(30, 38, 170, 118);

        erase({ data, width, height }, [{ cover: box(10, 8, 190, 56) }], [price], 1);

        expect(isDark(40, 30)).toBe(false);
        expect(isDark(40, 46)).toBe(false);
        expect(isDark(62, 70)).toBe(true);
        expect(isDark(62, 108)).toBe(true);
    });
});
