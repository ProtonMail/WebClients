import { getPassSize } from './detector';

describe('getPassSize', () => {
    it('enlarges a small image until its short side is 736', () => {
        expect(getPassSize(500, 400)).toEqual([928, 736]);
    });

    it('never makes a long, narrow image longer than one pass may be', () => {
        const [width, height] = getPassSize(2000, 90);
        expect(width).toBeLessThanOrEqual(2000 + 16);
        expect(width * height).toBeLessThan(2016 * 2016);
        expect(getPassSize(90, 1500)[1]).toBeLessThanOrEqual(2016);
    });

    it('keeps an image that is large enough as it is', () => {
        expect(getPassSize(2000, 1500)).toEqual([2016, 1504]);
    });
});
