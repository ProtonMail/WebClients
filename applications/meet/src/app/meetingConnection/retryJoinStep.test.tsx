import { JOIN_RETRY_DELAYS_MS, retryJoinStep } from './rejoinAttempts';

const unavailableError = Object.assign(new Error('Unavailable'), { status: 503 });
const unprocessableError = Object.assign(new Error('Unprocessable'), { status: 422 });

const unavailableWithRetryAfter = (seconds: string) =>
    Object.assign(new Error('Unavailable'), {
        status: 503,
        response: new Response(null, { status: 503, headers: { 'Retry-After': seconds } }),
    });

let isOnline: boolean;

const startStep = <T,>(step: () => Promise<T>) => {
    const controller = new AbortController();
    const result = retryJoinStep(step, { signal: controller.signal });
    result.catch(() => {});
    return { result, controller };
};

describe('retryJoinStep', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        isOnline = true;
        vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => isOnline);
        vi.spyOn(Math, 'random').mockReturnValue(1);
    });
    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it('resolves with the value of a step that succeeds after one retry of an unavailable API', async () => {
        const step = vi.fn().mockRejectedValueOnce(unavailableError).mockResolvedValue('joined');
        const { result } = startStep(step);

        await vi.advanceTimersByTimeAsync(JOIN_RETRY_DELAYS_MS[0] - 1);
        expect(step).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(1);
        await expect(result).resolves.toBe('joined');
        expect(step).toHaveBeenCalledTimes(2);
    });

    it('throws an error not worth retrying at once', async () => {
        const step = vi.fn().mockRejectedValue(unprocessableError);

        await expect(startStep(step).result).rejects.toBe(unprocessableError);
        expect(step).toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('throws at once while offline', async () => {
        isOnline = false;
        const step = vi.fn().mockRejectedValue(unavailableError);

        await expect(startStep(step).result).rejects.toBe(unavailableError);
        expect(step).toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('throws the last error once every retry is spent', async () => {
        const lastError = Object.assign(new Error('Bad gateway'), { status: 502 });
        const step = vi.fn();
        JOIN_RETRY_DELAYS_MS.forEach(() => step.mockRejectedValueOnce(unavailableError));
        step.mockRejectedValueOnce(lastError);
        const { result } = startStep(step);

        await vi.runAllTimersAsync();

        await expect(result).rejects.toBe(lastError);
        expect(step).toHaveBeenCalledTimes(JOIN_RETRY_DELAYS_MS.length + 1);
    });

    it('throws the error of the step and stops when aborted during the wait', async () => {
        const step = vi.fn().mockRejectedValueOnce(unavailableError).mockResolvedValue('joined');
        const { result, controller } = startStep(step);

        await vi.advanceTimersByTimeAsync(JOIN_RETRY_DELAYS_MS[0] / 2);
        controller.abort();

        await expect(result).rejects.toBe(unavailableError);
        await vi.runAllTimersAsync();
        expect(step).toHaveBeenCalledTimes(1);
    });

    it('throws a request timeout at once, as the person already waited it out', async () => {
        const timeoutError = Object.assign(new Error('Request timed out'), { name: 'TimeoutError' });
        const step = vi.fn().mockRejectedValue(timeoutError);

        await expect(startStep(step).result).rejects.toBe(timeoutError);
        expect(step).toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('waits for the Retry-After of the response when it is longer than the backoff', async () => {
        vi.spyOn(Math, 'random').mockReturnValue(0);
        const step = vi.fn().mockRejectedValueOnce(unavailableWithRetryAfter('5')).mockResolvedValue('joined');
        const { result } = startStep(step);

        await vi.advanceTimersByTimeAsync(5000 - 1);
        expect(step).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(1);
        await expect(result).resolves.toBe('joined');
        expect(step).toHaveBeenCalledTimes(2);
    });

    it('throws at once when the Retry-After is too long to wait on the join page', async () => {
        const error = unavailableWithRetryAfter('10');
        const step = vi.fn().mockRejectedValue(error);

        await expect(startStep(step).result).rejects.toBe(error);
        expect(step).toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount()).toBe(0);
    });
});
