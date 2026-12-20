import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

import { AnswerError, retryRequest } from './retryRequest';

describe('retryRequest', () => {
    const { signal } = new AbortController();
    const busy = Object.assign(new Error('Service Unavailable'), { status: 503 });

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('asks again until the server has room', async () => {
        const request = vi.fn().mockRejectedValueOnce(busy).mockRejectedValueOnce(busy).mockResolvedValue('answer');
        const result = retryRequest(request, signal);
        await vi.runAllTimersAsync();
        await expect(result).resolves.toBe('answer');
        expect(request).toHaveBeenCalledTimes(3);
    });

    it('asks again when the connection breaks in the middle of an answer', async () => {
        const request = vi.fn().mockRejectedValueOnce(new TypeError('network error')).mockResolvedValue('answer');
        const result = retryRequest(request, signal);
        await vi.runAllTimersAsync();
        await expect(result).resolves.toBe('answer');
    });

    it('gives up in the end', async () => {
        const request = vi.fn().mockRejectedValue(busy);
        const result = expect(retryRequest(request, signal)).rejects.toBe(busy);
        await vi.runAllTimersAsync();
        await result;
        expect(request).toHaveBeenCalledTimes(6);
    });

    it('does not repeat a request whose answer could not be used', async () => {
        const unusable = new AnswerError(new TypeError("Cannot read properties of undefined (reading 'trim')"));
        const request = vi.fn().mockRejectedValue(unusable);
        await expect(retryRequest(request, signal)).rejects.toBe(unusable);
        expect(request).toHaveBeenCalledTimes(1);
    });

    it('does not repeat a request that would fail again', async () => {
        const invalid = Object.assign(new Error('Unprocessable'), { status: 422 });
        const request = vi.fn().mockRejectedValue(invalid);
        await expect(retryRequest(request, signal)).rejects.toBe(invalid);
        expect(request).toHaveBeenCalledTimes(1);
    });

    describe('after too many requests', () => {
        const createLimit = (seconds?: number, data?: unknown) =>
            Object.assign(new Error('Too Many Requests'), {
                status: 429,
                data,
                response: { headers: new Headers(seconds ? { 'retry-after': String(seconds) } : {}) },
            });

        it('waits as long as the server asks', async () => {
            const request = vi.fn().mockRejectedValueOnce(createLimit(20)).mockResolvedValue('answer');
            const result = retryRequest(request, signal);
            await vi.advanceTimersByTimeAsync(19_900);
            expect(request).toHaveBeenCalledTimes(1);
            await vi.runAllTimersAsync();
            await expect(result).resolves.toBe('answer');
        });

        it('tries twice more when it does not say how long', async () => {
            const limit = createLimit();
            const request = vi.fn().mockRejectedValue(limit);
            const result = expect(retryRequest(request, signal)).rejects.toBe(limit);
            await vi.runAllTimersAsync();
            await result;
            expect(request).toHaveBeenCalledTimes(3);
        });

        it.each([
            ['the wait is too long', createLimit(3_600)],
            [
                'the limit of the plan is used up',
                createLimit(undefined, { Code: API_CUSTOM_ERROR_CODES.BANNED, Error: 'Limit reached' }),
            ],
        ])('gives up at once when %s', async (_, limit) => {
            const request = vi.fn().mockRejectedValue(limit);
            await expect(retryRequest(request, signal)).rejects.toBe(limit);
            expect(request).toHaveBeenCalledTimes(1);
        });
    });

    it('stops when the work is cancelled', async () => {
        const controller = new AbortController();
        const request = vi.fn().mockRejectedValue(busy);
        const result = expect(retryRequest(request, controller.signal)).rejects.toThrow();
        controller.abort();
        await vi.runAllTimersAsync();
        await result;
        expect(request).toHaveBeenCalledTimes(1);
    });
});
