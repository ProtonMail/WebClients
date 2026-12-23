import { createIntervalBuffer } from './createIntervalBuffer';

describe('createIntervalBuffer', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('flushes while items keep arriving', () => {
        const flush = vi.fn();
        const { push } = createIntervalBuffer<number>(flush);

        push(1);
        vi.advanceTimersByTime(20);
        push(2);
        vi.advanceTimersByTime(20);
        push(3);
        vi.advanceTimersByTime(30);

        expect(flush.mock.calls).toEqual([[[1, 2]], [[3]]]);
    });

    it('flushes waiting items once when drained', () => {
        const flush = vi.fn();
        const { push, drain } = createIntervalBuffer<number>(flush);

        push(1);
        drain();
        drain();
        vi.advanceTimersByTime(30);

        expect(flush.mock.calls).toEqual([[[1]]]);
    });

    it('drops waiting and new items once the signal is aborted', () => {
        const flush = vi.fn();
        const controller = new AbortController();
        const { push, drain } = createIntervalBuffer<number>(flush, controller.signal);

        push(1);
        controller.abort();
        vi.advanceTimersByTime(30);
        push(2);
        drain();

        expect(flush).not.toHaveBeenCalled();
    });
});
