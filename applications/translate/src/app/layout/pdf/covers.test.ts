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

    it('gives up on a page with too many shapes over its letters', () => {
        // A page-wide shape, and 200,000 small ones in its first cell: 201,024 entries, under the cap on entries, but
        // every letter in that cell is checked against 200,001 shapes, so the 50th passes the cap on checks.
        const page = { rect: rect(0, 0, 320, 320), order: 0, isOpaque: false };
        const small = Array.from({ length: 200_000 }, (_, index) => ({
            rect: rect(1, 1, 5, 5),
            order: index + 1,
            isOpaque: false,
        }));
        const covers = new Covers([page, ...small]);
        const found = Array.from({ length: 50 }, () => covers.near(rect(2, 2, 4, 4))?.length);
        expect(found).toEqual([...Array(49).fill(200_001), undefined]);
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
