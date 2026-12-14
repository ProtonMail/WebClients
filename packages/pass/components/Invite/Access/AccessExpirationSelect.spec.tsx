import { getEarliestExpiration } from './AccessExpirationSelect';

describe('getEarliestExpiration', () => {
    afterEach(() => vi.useRealTimers());

    test.each([
        ['mid-slot', '2026-12-03T16:47:12', '2026-12-03T18:00:00'],
        ['on a slot boundary', '2026-12-03T16:30:00', '2026-12-03T18:00:00'],
        ['late evening, rolls over to the next day', '2026-12-03T23:10:00', '2026-12-04T00:30:00'],
    ])('is at least an hour away, on the next slot (%s)', (_, now, expected) => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(now));

        const earliest = getEarliestExpiration();

        expect(earliest).toEqual(new Date(expected));
        expect(earliest.getTime() - Date.now()).toBeGreaterThan(60 * 60 * 1_000);
    });
});
