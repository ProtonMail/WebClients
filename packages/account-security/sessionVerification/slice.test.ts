import { updateServerTime } from '@protontech/crypto';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { getTestStore } from '@proton/redux-utilities/testing/getTestStore';

import { approveSessionVerificationRequest } from './actions';
import { sessionVerificationListener } from './listener';
import {
    type SessionVerificationRequest,
    fetchSessionVerificationRequests,
    selectSessionVerificationRequests,
    sessionVerificationReducer,
} from './slice';

const inTenMinutes = () => Math.floor(Date.now() / 1000) + 600;

const request = (SessionUID: string, ExpiresAt = inTenMinutes()): SessionVerificationRequest => ({
    SessionUID,
    LocalizedClientName: 'Proton Mail for web',
    ExpiresAt,
    Time: ExpiresAt - 1800,
    Details: [],
});

const setup = (api: ReturnType<typeof vi.fn>) => {
    const { store, startListening } = getTestStore({
        reducer: { ...sessionVerificationReducer },
        extraThunkArguments: { api } as unknown as ProtonThunkArguments,
    });
    sessionVerificationListener(startListening);
    const uids = () => selectSessionVerificationRequests(store.getState()).map(({ SessionUID }) => SessionUID);
    return { store, uids };
};

describe('session verification requests', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('keeps the newest fetch when an older response arrives last', async () => {
        let resolveOlder: (value: unknown) => void = () => {};
        const api = vi
            .fn()
            .mockReturnValueOnce(new Promise((resolve) => (resolveOlder = resolve)))
            .mockResolvedValueOnce({ SessionVerificationRequests: [request('newer')] });
        const { store, uids } = setup(api);

        const older = store.dispatch(fetchSessionVerificationRequests());
        await store.dispatch(fetchSessionVerificationRequests());
        resolveOlder({ SessionVerificationRequests: [request('older')] });
        await older;

        expect(uids()).toEqual(['newer']);
    });

    it('expires a request by the server clock, not the device clock', async () => {
        vi.useFakeTimers();
        const deviceNow = Date.now();
        // The device clock runs 10 minutes fast
        const serverNow = deviceNow - 10 * 60_000;
        updateServerTime(new Date(serverNow));
        const expiresAt = Math.floor(serverNow / 1000) + 5 * 60;
        const api = vi.fn().mockResolvedValue({ SessionVerificationRequests: [request('pending', expiresAt)] });
        const { store, uids } = setup(api);

        await store.dispatch(fetchSessionVerificationRequests());
        await vi.advanceTimersByTimeAsync(4 * 60_000);
        expect(uids()).toEqual(['pending']);

        await vi.advanceTimersByTimeAsync(2 * 60_000);
        expect(uids()).toEqual([]);
    });

    it('expires a later request on time, with no response in between to update the server time', async () => {
        vi.useFakeTimers();
        updateServerTime(new Date());
        const now = Math.floor(Date.now() / 1000);
        const api = vi.fn().mockResolvedValue({
            SessionVerificationRequests: [request('first', now + 5 * 60), request('second', now + 10 * 60)],
        });
        const { store, uids } = setup(api);

        await store.dispatch(fetchSessionVerificationRequests());
        await vi.advanceTimersByTimeAsync(5 * 60_000 + 1000);
        expect(uids()).toEqual(['second']);

        await vi.advanceTimersByTimeAsync(5 * 60_000);
        expect(uids()).toEqual([]);
    });

    it('refetches the list when an answer fails, as another session may have answered first', async () => {
        const api = vi
            .fn()
            .mockResolvedValueOnce({ SessionVerificationRequests: [request('answered-elsewhere')] })
            .mockRejectedValueOnce({ status: 422 })
            .mockResolvedValueOnce({ SessionVerificationRequests: [] });
        const { store, uids } = setup(api);
        await store.dispatch(fetchSessionVerificationRequests());

        await expect(store.dispatch(approveSessionVerificationRequest('answered-elsewhere'))).rejects.toEqual({
            status: 422,
        });
        await vi.waitFor(() => expect(uids()).toEqual([]));
    });
});
