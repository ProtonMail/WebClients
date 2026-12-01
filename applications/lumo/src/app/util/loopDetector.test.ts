import { captureMessage } from '@proton/shared/lib/helpers/sentry';

import { resetLoopDetector, trackRepeat } from './loopDetector';

vi.mock('@proton/shared/lib/helpers/sentry', () => {
    return { captureMessage: vi.fn() };
});

describe('trackRepeat', () => {
    beforeEach(() => {
        resetLoopDetector();
        vi.mocked(captureMessage).mockClear();
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    const repeat = (times: number, options: Parameters<typeof trackRepeat>[0]) => {
        for (let i = 0; i < times; i++) {
            trackRepeat(options);
        }
    };

    it('does not report up to the threshold', () => {
        repeat(5, { name: 'loop', threshold: 5 });
        expect(captureMessage).not.toHaveBeenCalled();
    });

    it('reports once when the threshold is exceeded within a minute', () => {
        repeat(20, { name: 'loop', threshold: 5, tags: { lumoRequestSource: 'send' } });

        expect(captureMessage).toHaveBeenCalledTimes(1);
        expect(captureMessage).toHaveBeenCalledWith(
            'Lumo loop detected: loop',
            expect.objectContaining({
                level: 'warning',
                tags: expect.objectContaining({ lumoLoop: 'loop', lumoRequestSource: 'send' }),
                extra: expect.objectContaining({ occurrencesLastMinute: 6, threshold: 5 }),
            })
        );
    });

    it('does not count occurrences older than a minute', () => {
        repeat(5, { name: 'loop', threshold: 5 });
        vi.advanceTimersByTime(61_000);
        repeat(5, { name: 'loop', threshold: 5 });
        expect(captureMessage).not.toHaveBeenCalled();
    });

    it('counts keys separately but reports a name once', () => {
        repeat(5, { name: 'loop', key: 'a', threshold: 5 });
        repeat(5, { name: 'loop', key: 'b', threshold: 5 });
        expect(captureMessage).not.toHaveBeenCalled();

        repeat(1, { name: 'loop', key: 'a', threshold: 5 });
        repeat(10, { name: 'loop', key: 'b', threshold: 5 });
        expect(captureMessage).toHaveBeenCalledTimes(1);
    });

    it('only computes details when reporting, and never sends the key', () => {
        const getDetails = vi.fn(() => {
            return { changedFields: ['attachments'] };
        });
        repeat(3, { name: 'loop', key: 'secret-attachment-id', threshold: 3, getDetails });
        expect(getDetails).not.toHaveBeenCalled();

        trackRepeat({ name: 'loop', key: 'secret-attachment-id', threshold: 3, getDetails });
        expect(getDetails).toHaveBeenCalledTimes(1);
        expect(JSON.stringify(vi.mocked(captureMessage).mock.calls)).not.toContain('secret-attachment-id');
    });
});
