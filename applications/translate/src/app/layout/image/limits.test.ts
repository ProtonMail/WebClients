import { MAX_IMAGE_LINES, getMaxImageRequests } from './limits';

describe('getMaxImageRequests', () => {
    it('counts the requests an image with the most lines may take', () => {
        expect(MAX_IMAGE_LINES).toBe(500);
        // Reading: 16 sheets of 32, 50 of 10, 167 of 3. Translating: 21 parts, 3 rounds each. Labels: 1.
        expect(getMaxImageRequests()).toBe(16 + 50 + 167 + 21 * 3 + 1);
    });

    it('grows with the lines', () => {
        expect(getMaxImageRequests(1)).toBe(3 + 3 + 1);
        expect(getMaxImageRequests(100)).toBeLessThan(getMaxImageRequests(200));
    });
});
