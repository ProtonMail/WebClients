import type { Line, Quad } from './quads';
import { areApart, areListed, getClusters, joinRows } from './quads';

const line = (text: string, x: number, y: number, width: number, height = 20): Line => {
    const quad: Quad = [
        [x, y],
        [x + width, y],
        [x + width, y + height],
        [x, y + height],
    ];
    return { text, quad, size: height, hasBullet: false };
};
const getTexts = (lines: Line[]) => lines.map(({ text }) => text);

describe('getClusters', () => {
    it('keeps the lines of a column together and reads columns from left to right', () => {
        const lines = [
            line('right 1', 400, 0, 200),
            line('left 2', 0, 26, 200),
            line('left 1', 0, 0, 200),
            line('right 2', 400, 26, 200),
        ];
        expect(getClusters(lines).map(getTexts)).toEqual([
            ['left 1', 'left 2'],
            ['right 1', 'right 2'],
        ]);
    });
});

describe('joinRows', () => {
    it('joins two pieces of one printed line, but not two columns', () => {
        expect(getTexts(joinRows([line('Roast', 0, 0, 80), line('beef', 88, 1, 60)]))).toEqual(['Roast beef']);
        expect(joinRows([line('Tier', 0, 0, 40), line('Provider', 80, 0, 90)])).toHaveLength(2);
    });
});

describe('areApart', () => {
    it('tells a paragraph from texts that only stand near each other', () => {
        expect(areApart([line('one', 0, 0, 200), line('two', 0, 26, 180)])).toBe(false);
        expect(areApart([line('Tier', 0, 0, 40), line('Provider', 80, 0, 90)])).toBe(true);
        expect(areApart([line('Title', 0, 0, 200, 40), line('text', 0, 45, 180)])).toBe(true);
    });
});

describe('areListed', () => {
    it('recognises entries that each have a price of their own', () => {
        const dishes = [line('Soup', 0, 0, 100), line('Salad', 0, 30, 100)];
        const prices = [line('6,50 €', 300, 0, 60), line('9,80 €', 300, 30, 60)];
        expect(areListed(dishes, [...dishes, ...prices])).toBe(true);
        expect(areListed(dishes, dishes)).toBe(false);
    });
});
