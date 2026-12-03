import { SERIES_PALETTE, fillColorVariable, seriesFill } from './palette';

describe('seriesFill', () => {
    it('hands each series the palette colour for its position, starting over once it runs out', () => {
        expect(SERIES_PALETTE.map((_fill, index) => seriesFill(index))).toEqual(SERIES_PALETTE);
        expect(seriesFill(SERIES_PALETTE.length)).toBe(SERIES_PALETTE[0]);
    });

    it('draws from the palette a caller gives', () => {
        expect([0, 1, 2, 3].map((index) => seriesFill(index, ['info', 'primary', 'success']))).toEqual([
            'info',
            'primary',
            'success',
            'info',
        ]);
    });
});

describe('fillColorVariable', () => {
    it('names the theme variable a fill resolves to, for markup drawn beside a chart', () => {
        expect(fillColorVariable('primary')).toBe('var(--primary)');
        expect(fillColorVariable('info')).toBe('var(--signal-info)');
        expect(fillColorVariable('neutral')).toBe('var(--text-weak)');
    });
});
