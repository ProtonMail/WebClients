import { dropForeignInk } from './blocks';

/** A mask of `width` × `height`, with ink in each rectangle given as [x0, y0, x1, y1], ends excluded. */
const mask = (width: number, height: number, ...rectangles: [number, number, number, number][]) => {
    const isInk = new Uint8Array(width * height);
    for (const [x0, y0, x1, y1] of rectangles) {
        for (let y = y0; y < y1; y++) {
            for (let x = x0; x < x1; x++) {
                isInk[y * width + x] = 1;
            }
        }
    }
    return isInk;
};

const hasInk = (isInk: Uint8Array<ArrayBuffer>, width: number, [x0, y0, x1, y1]: [number, number, number, number]) => {
    for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
            if (isInk[y * width + x]) {
                return true;
            }
        }
    }
    return false;
};

describe('dropForeignInk', () => {
    const [width, height] = [100, 60];
    const letters: [number, number, number, number] = [10, 24, 90, 44];

    it('clears the descender of the line above, and keeps the letters', () => {
        const descender: [number, number, number, number] = [50, 0, 53, 14];
        const isInk = mask(width, height, letters, descender);
        dropForeignInk(isInk, width, height);
        expect(hasInk(isInk, width, descender)).toBe(false);
        expect(hasInk(isInk, width, letters)).toBe(true);
    });

    it('clears the top of the line below', () => {
        const below: [number, number, number, number] = [20, 52, 80, 60];
        const isInk = mask(width, height, letters, below);
        dropForeignInk(isInk, width, height);
        expect(hasInk(isInk, width, below)).toBe(false);
        expect(hasInk(isInk, width, letters)).toBe(true);
    });

    it('keeps letters that fill the box, and an accent that stays inside it', () => {
        const tall: [number, number, number, number] = [10, 0, 20, 60];
        const accent: [number, number, number, number] = [40, 16, 46, 20];
        const isInk = mask(width, height, letters, tall, accent);
        dropForeignInk(isInk, width, height);
        expect(hasInk(isInk, width, tall)).toBe(true);
        expect(hasInk(isInk, width, accent)).toBe(true);
    });
});
