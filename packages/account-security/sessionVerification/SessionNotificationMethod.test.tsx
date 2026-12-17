import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Mock } from 'vitest';

import { ApiContext } from '@proton/app-context/apiContext';
import UnauthenticatedApiProvider from '@proton/components/containers/api/UnauthenticatedApiProvider';
import type { ApiListenerCallback, ApiVerificationEvent } from '@proton/shared/lib/api/createApi';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import type { UnauthenticatedApi } from '@proton/shared/lib/unauthApi/unAuthenticatedApi';

import SessionNotificationMethod from './SessionNotificationMethod';

vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: vi.fn() }),
}));

const POLL_INTERVAL_MS = 2500;
const FALLBACK_DELAY_MS = 10000;

const renderMethod = (api: Mock, destinations?: string[]) => {
    const onSubmit = vi.fn();
    const onError = vi.fn();
    const { unmount } = render(
        <ApiContext.Provider value={api as any}>
            <SessionNotificationMethod uid="uid-1" destinations={destinations} onSubmit={onSubmit} onError={onError} />
        </ApiContext.Provider>
    );
    return { onSubmit, onError, unmount };
};

const statusError = (code: number) => ({ status: 422, data: { Code: code, Error: 'error' } });
const PENDING = statusError(API_CUSTOM_ERROR_CODES.SESSION_VERIFICATION_PENDING);
const EXPIRED = statusError(API_CUSTOM_ERROR_CODES.SESSION_VERIFICATION_EXPIRED);
const APPROVED = { Code: 1000 };

const deferred = () => {
    let resolve: (value: typeof APPROVED) => void = () => {};
    const promise = new Promise<typeof APPROVED>((done) => {
        resolve = done;
    });
    return { promise, resolve };
};

describe('SessionNotificationMethod', () => {
    beforeEach(() => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
    });

    afterEach(() => {
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
    });

    it('lists the destinations the backend sent, in order and nothing else', () => {
        const api = vi.fn().mockRejectedValue(PENDING);
        renderMethod(api, ['Proton Mail for web', 'Proton Mail for Windows']);

        const items = screen.getAllByRole('listitem').filter((item) => item.closest('ul'));
        expect(items.map((item) => item.textContent)).toEqual(['Proton Mail for web', 'Proton Mail for Windows']);
    });

    it('completes via onSubmit once the sign-in is approved', async () => {
        const api = vi.fn().mockRejectedValueOnce(PENDING).mockResolvedValue(APPROVED);
        const { onSubmit, onError } = renderMethod(api);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(0);
        });
        expect(onSubmit).not.toHaveBeenCalled();

        await act(async () => {
            await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
        });

        expect(onSubmit).toHaveBeenCalledWith('', 'session-notification');
        expect(onError).not.toHaveBeenCalled();
    });

    it('does not complete on any other answer, such as the feature being off', async () => {
        const api = vi.fn().mockRejectedValue(statusError(API_CUSTOM_ERROR_CODES.NOT_ALLOWED));
        const { onSubmit, onError } = renderMethod(api);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 2);
        });

        expect(api).toHaveBeenCalledTimes(3);
        expect(onSubmit).not.toHaveBeenCalled();
        expect(onError).not.toHaveBeenCalled();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('lets "continue" complete once the sign-in is approved', async () => {
        const api = vi.fn().mockRejectedValue(PENDING);
        const { onSubmit } = renderMethod(api);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(FALLBACK_DELAY_MS);
        });
        expect(onSubmit).not.toHaveBeenCalled();
        api.mockResolvedValue(APPROVED);

        const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
        await user.click(screen.getByRole('button', { name: /continue/i }));
        await act(async () => {
            await vi.advanceTimersByTimeAsync(0);
        });

        expect(onSubmit).toHaveBeenCalledTimes(1);
        expect(onSubmit).toHaveBeenCalledWith('', 'session-notification');
    });

    it('keeps polling while pending', async () => {
        const api = vi.fn().mockRejectedValue(PENDING);
        const { onSubmit, onError } = renderMethod(api);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(0);
        });
        expect(api).toHaveBeenCalledTimes(1);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
        });
        expect(api).toHaveBeenCalledTimes(2);
        expect(onSubmit).not.toHaveBeenCalled();
        expect(onError).not.toHaveBeenCalled();
    });

    it('stops polling once denied or expired and says so before going back to sign-in', async () => {
        const api = vi.fn().mockRejectedValue(EXPIRED);
        const { onSubmit, onError } = renderMethod(api);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3);
        });
        expect(api).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('alert').textContent).toMatch(/wasn't approved/i);
        expect(onError).not.toHaveBeenCalled();
        expect(onSubmit).not.toHaveBeenCalled();

        const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
        await user.click(screen.getByRole('button', { name: /back to sign in/i }));

        expect(onError).toHaveBeenCalledWith(EXPIRED);
    });

    it("polls the held session's status by its UID without error notifications", async () => {
        const api = vi.fn().mockRejectedValue(PENDING);
        renderMethod(api);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(0);
        });

        expect(api).toHaveBeenCalledWith({
            url: 'account/v1/session-verifications/uid-1/status',
            method: 'get',
            silence: true,
        });
    });

    it('does not complete when a poll answers after the tab was switched', async () => {
        const approval = deferred();
        const api = vi.fn().mockRejectedValueOnce(PENDING).mockReturnValueOnce(approval.promise);
        const { onSubmit, unmount } = renderMethod(api);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
        });
        expect(api).toHaveBeenCalledTimes(2);

        unmount();
        await act(async () => {
            approval.resolve(APPROVED);
        });

        expect(onSubmit).not.toHaveBeenCalled();
    });

    it('does not complete when "continue" answers after the tab was switched', async () => {
        const api = vi.fn().mockRejectedValue(PENDING);
        const { onSubmit, unmount } = renderMethod(api);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(FALLBACK_DELAY_MS);
        });
        const approval = deferred();
        api.mockReturnValueOnce(approval.promise);

        const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
        await user.click(screen.getByRole('button', { name: /continue/i }));
        unmount();
        await act(async () => {
            approval.resolve(APPROVED);
        });

        expect(onSubmit).not.toHaveBeenCalled();
    });

    it('keeps polling on transient errors', async () => {
        const api = vi.fn().mockRejectedValue({ status: 500 });
        const { onError } = renderMethod(api);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(0);
        });
        expect(api).toHaveBeenCalledTimes(1);
        expect(onError).not.toHaveBeenCalled();

        await act(async () => {
            await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
        });
        expect(api).toHaveBeenCalledTimes(2);
        expect(onError).not.toHaveBeenCalled();
    });

    it('shows waiting status only, offering the manual re-check once the wait looks stuck', async () => {
        const api = vi.fn().mockRejectedValue(PENDING);
        renderMethod(api);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(0);
        });
        expect(screen.getByText(/waiting for your approval/i)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /continue/i })).not.toBeInTheDocument();

        await act(async () => {
            await vi.advanceTimersByTimeAsync(FALLBACK_DELAY_MS);
        });
        expect(screen.getByRole('button', { name: /continue/i })).toBeEnabled();
        expect(screen.queryByText(/waiting for your approval/i)).not.toBeInTheDocument();
    });

    it('offers Lumo when the sign-in page passes it, then gives way to support', async () => {
        const open = vi.fn();
        render(
            <ApiContext.Provider value={vi.fn().mockRejectedValue(PENDING)}>
                <SessionNotificationMethod uid="uid-1" onSubmit={vi.fn()} onError={vi.fn()} onGetHelpFromLumo={open} />
            </ApiContext.Provider>
        );

        await act(async () => {
            await vi.advanceTimersByTimeAsync(FALLBACK_DELAY_MS);
        });
        await userEvent.click(screen.getByRole('button', { name: /get help from/i }));

        expect(open).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('link', { name: 'Contact support' })).toBeInTheDocument();
    });

    it('shows the refused message when the manual "continue" button finds it denied or expired', async () => {
        const api = vi.fn().mockRejectedValue(PENDING);
        renderMethod(api);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(FALLBACK_DELAY_MS);
        });
        api.mockRejectedValue(EXPIRED);

        const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
        await user.click(screen.getByRole('button', { name: /continue/i }));
        await act(async () => {
            await vi.advanceTimersByTimeAsync(0);
        });

        expect(screen.getByRole('alert').textContent).toMatch(/wasn't approved/i);
    });

    it('says the sign-in is not approved yet when "continue" finds it still pending', async () => {
        const api = vi.fn().mockRejectedValue(PENDING);
        const { onSubmit } = renderMethod(api);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(FALLBACK_DELAY_MS);
        });

        const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
        await user.click(screen.getByRole('button', { name: /continue/i }));
        await act(async () => {
            await vi.advanceTimersByTimeAsync(0);
        });

        expect(screen.getByRole('alert').textContent).toMatch(/not approved yet/i);
        expect(onSubmit).not.toHaveBeenCalled();
    });

    it('polls every 2.5s for the first 30s, then backs off', async () => {
        const api = vi.fn().mockRejectedValue(PENDING);
        renderMethod(api);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(30_000);
        });
        const callsInFirst30s = api.mock.calls.length;
        expect(callsInFirst30s).toBe(13);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(30_000);
        });
        expect(api.mock.calls.length - callsInFirst30s).toBe(6);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(30 * 60_000);
        });
        expect(api.mock.calls.length).toBeLessThan(120);
    });
});

describe('SessionNotificationMethod during sign-in', () => {
    it("polls through the app's api, without the held session's credentials", async () => {
        const appApi = vi.fn().mockRejectedValue(PENDING);
        const listeners: ApiListenerCallback[] = [];
        const signInApi = {
            apiCallback: vi.fn().mockRejectedValue(PENDING),
            addEventListener: (listener: ApiListenerCallback) => listeners.push(listener),
            removeEventListener: vi.fn(),
            setChallenge: vi.fn(),
        } as unknown as UnauthenticatedApi;
        const verification: ApiVerificationEvent = {
            type: 'handle-verification',
            payload: {
                token: 'hv-token',
                methods: ['session-notification'],
                sessionNotification: { uid: 'held-uid', destinations: [] },
                title: 'Verify it is you',
                error: {},
                onVerify: vi.fn(),
                resolve: vi.fn(),
                reject: vi.fn(),
            },
        };

        render(
            <ApiContext.Provider value={appApi}>
                <UnauthenticatedApiProvider
                    unauthenticatedApi={signInApi}
                    sessionNotificationMethod={SessionNotificationMethod}
                >
                    {null}
                </UnauthenticatedApiProvider>
            </ApiContext.Provider>
        );
        act(() => {
            listeners.forEach((listener) => listener(verification));
        });

        const status = expect.objectContaining({ url: 'account/v1/session-verifications/held-uid/status' });
        // Real timers: the sign-in modal mounts lazily, which can take longer than the default 1s on a loaded CI runner
        await waitFor(() => expect(appApi).toHaveBeenCalledWith(status), { timeout: 5_000 });
        expect(signInApi.apiCallback).not.toHaveBeenCalledWith(status);
    });
});
