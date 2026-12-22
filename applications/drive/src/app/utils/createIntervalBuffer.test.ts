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
        const { push } = createIntervalBuffer<number>(flush, 30);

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
        const { push, drain } = createIntervalBuffer<number>(flush, 30);

        push(1);
        drain();
        drain();
        vi.advanceTimersByTime(30);

        expect(flush.mock.calls).toEqual([[[1]]]);
    });
});
