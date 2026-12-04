import { updateServerTime } from '@protontech/crypto';

import { getServerNow } from './serverNow';

describe('getServerNow', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('applies the server offset to the local clock and keeps moving forward', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-04T11:00:00Z'));
        updateServerTime(new Date('2026-12-04T10:00:00Z'), new Date('2026-12-04T11:00:00Z'));

        expect(getServerNow()).toBe(new Date('2026-12-04T10:00:00Z').getTime());

        vi.advanceTimersByTime(30_000);

        expect(getServerNow()).toBe(new Date('2026-12-04T10:00:30Z').getTime());
    });
});
