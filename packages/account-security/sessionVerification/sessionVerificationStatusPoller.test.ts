import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import { SessionVerificationStatusPoller } from './sessionVerificationStatusPoller';

const statusError = (code: number) => ({ status: 422, data: { Code: code, Error: 'error' } });
const PENDING = statusError(API_CUSTOM_ERROR_CODES.SESSION_VERIFICATION_PENDING);
const EXPIRED = statusError(API_CUSTOM_ERROR_CODES.SESSION_VERIFICATION_EXPIRED);

const createPoller = (api: Api) => {
    const onApproved = vi.fn();
    const onRefused = vi.fn();
    const poller = new SessionVerificationStatusPoller({ api, uid: 'uid-1', onApproved, onRefused });
    return { poller, onApproved, onRefused };
};

describe('SessionVerificationStatusPoller', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('approves once when a manual check races the poll', async () => {
        const api = vi.fn().mockResolvedValue({ Code: 1000 });
        const { poller, onApproved } = createPoller(api);

        poller.start();
        await expect(poller.check()).resolves.toBe(false);
        await vi.advanceTimersByTimeAsync(60_000);

        expect(api).toHaveBeenCalledTimes(2);
        expect(onApproved).toHaveBeenCalledTimes(1);
    });

    it('calls nothing when a check answers after stop', async () => {
        const api = vi.fn().mockResolvedValueOnce({ Code: 1000 }).mockRejectedValueOnce(EXPIRED);
        const { poller, onApproved, onRefused } = createPoller(api);

        poller.start();
        poller.stop();
        await expect(poller.check()).rejects.toBe(EXPIRED);

        expect(onApproved).not.toHaveBeenCalled();
        expect(onRefused).not.toHaveBeenCalled();
    });

    it('refuses once and stops polling', async () => {
        const api = vi.fn().mockRejectedValue(EXPIRED);
        const { poller, onRefused } = createPoller(api);

        poller.start();
        await expect(poller.check()).rejects.toBe(EXPIRED);
        await vi.advanceTimersByTimeAsync(60_000);

        expect(api).toHaveBeenCalledTimes(2);
        expect(onRefused).toHaveBeenCalledTimes(1);
        expect(onRefused).toHaveBeenCalledWith(EXPIRED);
    });

    it('keeps a single poll loop when restarted', async () => {
        const api = vi.fn().mockRejectedValue(PENDING);
        const { poller } = createPoller(api);

        poller.start();
        poller.stop();
        poller.start();
        await vi.advanceTimersByTimeAsync(0);
        expect(api).toHaveBeenCalledTimes(2);

        await vi.advanceTimersByTimeAsync(2500);
        expect(api).toHaveBeenCalledTimes(3);
    });
});
