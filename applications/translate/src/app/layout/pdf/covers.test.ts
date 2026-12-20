import { Covers } from './covers';
import { rect } from './geometry';

describe('Covers', () => {
    it('finds the shapes that can hold a letter, and not those elsewhere on the page', () => {
        const box = { rect: rect(10, 10, 100, 30), order: 1, isOpaque: true };
        const far = { rect: rect(500, 700, 560, 720), order: 2, isOpaque: true };
        const page = { rect: rect(0, 0, 600, 800), order: 0, isOpaque: false };
        const covers = new Covers([box, far, page]);
        expect(covers.near(rect(20, 15, 28, 25))).toEqual(expect.arrayContaining([box, page]));
        expect(covers.near(rect(20, 15, 28, 25))).not.toContain(far);
        expect(covers.near(rect(510, 705, 518, 715))).toEqual(expect.arrayContaining([far, page]));
        // Sticking out by less than the margin still counts
        expect(covers.near(rect(9.6, 15, 18, 25))).toContain(box);
    });

    it('gives up quickly on a page with too many shapes over its letters', () => {
        // 200,000 rectangles over the same line: every letter is under all of them.
        const all = Array.from({ length: 200_000 }, (_, order) => ({
            rect: rect(0, 0, 300, 20),
            order,
            isOpaque: false,
        }));
        const covers = new Covers(all);
        const started = performance.now();
        let found: unknown = [];
        for (let i = 0; i < 50_000 && found; i++) {
            found = covers.near(rect(i % 290, 5, (i % 290) + 6, 15));
        }
        expect(found).toBeUndefined();
        expect(performance.now() - started).toBeLessThan(1000);
    });

    it('gives up on shapes that would fill too many cells', () => {
        const all = Array.from({ length: 2_000 }, (_, order) => ({
            rect: rect(0, 0, 600, 800),
            order,
            isOpaque: false,
        }));
        expect(new Covers(all).near(rect(10, 10, 16, 20))).toBeUndefined();
    });
});
