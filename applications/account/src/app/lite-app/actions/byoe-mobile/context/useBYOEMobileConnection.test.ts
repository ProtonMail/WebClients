import { act, renderHook } from '@testing-library/react';

import { buildAddress } from '@proton/account/testing/buildAddress';
import type { ReconnectBYOEAddressResult } from '@proton/activation/src/byoe/reconnectBYOEAddress.interface';
import type { OAuthCallbackResult, OAuthRedirectState } from '@proton/activation/src/byoe/useOAuthRedirectFlow.helpers';
import { readOAuthCallback, storeOAuthRedirectState } from '@proton/activation/src/byoe/useOAuthRedirectFlow.helpers';
import type { ImportToken } from '@proton/activation/src/interface';
import { trackAccountImportBYOEError } from '@proton/activation/src/telemetry/accountImportFlow';
import { ADDRESS_FLAGS, ADDRESS_STATUS } from '@proton/shared/lib/constants';

import { useBYOEMobileConnection } from './useBYOEMobileConnection';

const mockCreateNotification = vi.fn();
vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: mockCreateNotification }),
}));

const mockReplaceUrl = vi.fn();
vi.mock('@proton/shared/lib/helpers/browser', () => ({ replaceUrl: (url: string) => mockReplaceUrl(url) }));

const mockTrackConnectSucceeded = vi.fn();
const mockTrackConnectFailed = vi.fn();
vi.mock('../telemetry/useBYOEMobileTelemetry', () => ({
    useBYOEMobileTelemetry: () => ({
        trackConnectSucceeded: mockTrackConnectSucceeded,
        trackConnectFailed: mockTrackConnectFailed,
    }),
}));

const mockConnectBYOEAddressWithCode = vi.fn();
vi.mock('@proton/activation/src/byoe/useConnectBYOEAddress', () => ({
    useConnectBYOEAddress: () => ({
        connectBYOEAddressWithCode: mockConnectBYOEAddressWithCode,
        claimBYOEAddress: vi.fn(),
    }),
}));

const mockGetExistingToken = vi.fn();
const mockReconnectWithToken = vi.fn();
const mockReconnectWithCode = vi.fn();
vi.mock('@proton/activation/src/byoe/useReconnectBYOEAddress', () => ({
    useReconnectBYOEAddress: () => ({
        getExistingToken: mockGetExistingToken,
        reconnectWithToken: mockReconnectWithToken,
        reconnectWithCode: mockReconnectWithCode,
    }),
}));

const disconnectedAddress = buildAddress({
    ID: 'address-id',
    Email: 'Jane@gmail.com',
    Status: ADDRESS_STATUS.STATUS_ENABLED,
    Flags: ADDRESS_FLAGS.BYOE | ADDRESS_FLAGS.FLAG_DISABLE_E2EE | ADDRESS_FLAGS.FLAG_DISABLE_EXPECTED_SIGNED,
});
const connectedAddress = buildAddress({
    ID: 'active-id',
    Email: 'Alex@gmail.com',
    Status: ADDRESS_STATUS.STATUS_ENABLED,
    Flags: ADDRESS_FLAGS.BYOE,
});
vi.mock('@proton/activation/src/hooks/useBYOEAddresses', () => ({
    useBYOEAddresses: () => ({ addresses: [disconnectedAddress, connectedAddress], loading: false }),
}));

vi.mock('@proton/activation/src/telemetry/accountImportFlow', () => ({ trackAccountImportBYOEError: vi.fn() }));

const redirectUri = 'https://account.proton.me/oauth/callback';
const token = { ID: 'token-id', Account: 'jane@gmail.com' } as ImportToken;
const success: ReconnectBYOEAddressResult = { status: 'success', address: disconnectedAddress };

const setup = () => {
    const setStatus = vi.fn();
    const { result } = renderHook(() => useBYOEMobileConnection({ redirectUri, defaultImportEmails: true, setStatus }));
    return { result, setStatus };
};

const getReconnectCallback = (
    type: 'code' | 'error',
    reconnectAddressID = disconnectedAddress.ID
): Extract<OAuthCallbackResult, { type: 'code' | 'error' }> => {
    const state = { uid: 'uid', importEmails: false, reconnectAddressID };
    return type === 'code' ? { type: 'code', code: 'google-code', state } : { type: 'error', state };
};

describe('useBYOEMobileConnection reconnection', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockReconnectWithToken.mockResolvedValue(success);
        mockReconnectWithCode.mockResolvedValue(success);
    });

    describe('reconnectAddress', () => {
        it('reconnects with the existing token and tells the user', async () => {
            mockGetExistingToken.mockResolvedValue(token);
            const { result, setStatus } = setup();

            let outcome;
            await act(async () => {
                outcome = await result.current.reconnectAddress(disconnectedAddress);
            });

            expect(outcome).toBe('reconnected');
            expect(mockReconnectWithToken).toHaveBeenCalledWith(disconnectedAddress, token);
            expect(setStatus.mock.calls).toEqual([['reconnecting'], ['reconnecting'], ['idle']]);
            expect(mockCreateNotification).toHaveBeenCalledWith({ text: 'Address reconnected.' });
            expect(result.current.error).toBeNull();
        });

        it('asks for the permission when there is no token, and keeps the screen locked', async () => {
            mockGetExistingToken.mockResolvedValue(undefined);
            const { result, setStatus } = setup();

            let outcome;
            await act(async () => {
                outcome = await result.current.reconnectAddress(disconnectedAddress);
            });

            expect(outcome).toBe('permission-required');
            expect(mockReconnectWithToken).not.toHaveBeenCalled();
            expect(setStatus).toHaveBeenCalledTimes(1);
            expect(setStatus).toHaveBeenCalledWith('reconnecting');
        });

        it('asks for the permission when the token lookup fails', async () => {
            mockGetExistingToken.mockRejectedValue(new Error('network'));
            const { result } = setup();

            let outcome;
            await act(async () => {
                outcome = await result.current.reconnectAddress(disconnectedAddress);
            });

            expect(outcome).toBe('permission-required');
            expect(mockReconnectWithToken).not.toHaveBeenCalled();
        });

        it('shows the failure message and unlocks the screen, without setting an error', async () => {
            mockGetExistingToken.mockResolvedValue(token);
            mockReconnectWithToken.mockResolvedValue({
                status: 'failure',
                reason: { type: 'unknown', message: 'Could not update the address' },
            });
            const { result, setStatus } = setup();

            await act(() => result.current.reconnectAddress(disconnectedAddress));

            expect(mockCreateNotification).toHaveBeenCalledWith({
                type: 'error',
                text: 'Could not update the address',
            });
            expect(setStatus).toHaveBeenLastCalledWith('idle');
            expect(result.current.error).toBeNull();
        });

        it('does not add a notification for a wrong account, the sync already told the user', async () => {
            mockGetExistingToken.mockResolvedValue(token);
            mockReconnectWithToken.mockResolvedValue({ status: 'failure', reason: { type: 'wrong-account' } });
            const { result } = setup();

            await act(() => result.current.reconnectAddress(disconnectedAddress));

            expect(mockCreateNotification).not.toHaveBeenCalled();
        });

        it('shows a generic error and unlocks the screen when the reconnection throws', async () => {
            mockGetExistingToken.mockResolvedValue(token);
            mockReconnectWithToken.mockRejectedValue(new Error('boom'));
            const { result, setStatus } = setup();

            await act(() => result.current.reconnectAddress(disconnectedAddress));

            expect(mockCreateNotification).toHaveBeenCalledWith({
                type: 'error',
                text: "We couldn't reconnect this address.",
            });
            expect(setStatus).toHaveBeenLastCalledWith('idle');
        });
    });

    describe('handleOAuthCallback', () => {
        it('reconnects through the code when the address to reconnect is a known one', async () => {
            const { result, setStatus } = setup();

            await act(() => result.current.handleOAuthCallback(getReconnectCallback('code')));

            expect(mockReconnectWithCode).toHaveBeenCalledWith(disconnectedAddress, {
                code: 'google-code',
                redirectUri,
            });
            expect(mockConnectBYOEAddressWithCode).not.toHaveBeenCalled();
            expect(setStatus.mock.calls).toEqual([['connecting'], ['idle']]);
            expect(result.current.connectingEmail).toBe(disconnectedAddress.Email);
            expect(result.current.error).toBeNull();
        });

        it('connects a new address when the address to reconnect is unknown', async () => {
            mockConnectBYOEAddressWithCode.mockResolvedValue({
                status: 'success',
                address: disconnectedAddress,
                importEmails: false,
            });
            const { result } = setup();

            await act(() => result.current.handleOAuthCallback(getReconnectCallback('code', 'unknown-id')));

            expect(mockReconnectWithCode).not.toHaveBeenCalled();
            expect(mockConnectBYOEAddressWithCode).toHaveBeenCalledTimes(1);
            expect(mockTrackConnectSucceeded).toHaveBeenCalledTimes(1);
        });

        it('asks before reconnecting a previously connected address', async () => {
            mockConnectBYOEAddressWithCode.mockResolvedValue({
                status: 'failure',
                reason: { type: 'already-added', addressID: disconnectedAddress.ID },
            });
            const { result } = setup();

            await act(() => result.current.handleOAuthCallback(getReconnectCallback('code', 'unknown-id')));

            expect(result.current.error).toEqual({ type: 'previously-connected', addressID: disconnectedAddress.ID });
            expect(mockGetExistingToken).not.toHaveBeenCalled();
            expect(mockReconnectWithToken).not.toHaveBeenCalled();
            expect(mockTrackConnectFailed).not.toHaveBeenCalled();
        });

        it('keeps the already connected response for an active address', async () => {
            const reason = { type: 'already-added', addressID: connectedAddress.ID };
            mockConnectBYOEAddressWithCode.mockResolvedValue({ status: 'failure', reason });
            const { result } = setup();

            await act(() => result.current.handleOAuthCallback(getReconnectCallback('code', 'unknown-id')));

            expect(result.current.error).toEqual(reason);
        });

        it('does not track a success when the connection fails', async () => {
            mockConnectBYOEAddressWithCode.mockResolvedValue({ status: 'failure', reason: { type: 'unknown' } });
            const { result } = setup();

            await act(() => result.current.handleOAuthCallback(getReconnectCallback('code', 'unknown-id')));

            expect(mockTrackConnectSucceeded).not.toHaveBeenCalled();
            expect(mockTrackConnectFailed).toHaveBeenCalledWith('unknown');
        });

        it('does not track a failure for the claimable address confirmation', async () => {
            mockConnectBYOEAddressWithCode.mockResolvedValue({
                status: 'failure',
                reason: { type: 'claimable-address', email: 'jane@gmail.com', importEmails: false },
            });
            const { result } = setup();

            await act(() => result.current.handleOAuthCallback(getReconnectCallback('code', 'unknown-id')));

            expect(mockTrackConnectFailed).not.toHaveBeenCalled();
        });

        it('tracks token-failed when Google returns an error', async () => {
            const { result } = setup();

            await act(() => result.current.handleOAuthCallback(getReconnectCallback('error', 'unknown-id')));

            expect(mockTrackConnectFailed).toHaveBeenCalledWith('token-failed');
        });

        it('only notifies when the user declined the permission of a reconnection', async () => {
            const { result, setStatus } = setup();

            await act(() => result.current.handleOAuthCallback(getReconnectCallback('error')));

            expect(mockCreateNotification).toHaveBeenCalledWith({
                type: 'error',
                text: 'Permissions request failed.',
            });
            expect(result.current.error).toBeNull();
            expect(setStatus).not.toHaveBeenCalled();
            expect(trackAccountImportBYOEError).not.toHaveBeenCalled();
            expect(mockReconnectWithCode).not.toHaveBeenCalled();
        });
    });

    describe('hand back to the native app', () => {
        const getCallback = (state: {
            redirect?: string;
            autoConnect?: boolean;
        }): Extract<OAuthCallbackResult, { type: 'code' }> => ({
            type: 'code',
            code: 'google-code',
            state: { uid: 'uid', importEmails: true, ...state },
        });

        beforeEach(() => {
            mockConnectBYOEAddressWithCode.mockResolvedValue({
                status: 'success',
                address: disconnectedAddress,
                importEmails: true,
            });
        });

        it('redirects to the app after an automatic connection', async () => {
            const { result, setStatus } = setup();

            await act(() =>
                result.current.handleOAuthCallback(
                    getCallback({ redirect: 'protonmail://connect-gmail/complete', autoConnect: true })
                )
            );

            expect(mockReplaceUrl).toHaveBeenCalledWith(
                'protonmail://connect-gmail/complete?status=success&email=Jane%40gmail.com'
            );
            expect(setStatus).not.toHaveBeenCalledWith('idle');
        });

        it.each([{ autoConnect: false }, { autoConnect: undefined }])(
            'stays on the page after a manual connection ($autoConnect)',
            async ({ autoConnect }) => {
                const { result, setStatus } = setup();

                await act(() =>
                    result.current.handleOAuthCallback(
                        getCallback({ redirect: 'protonmail://connect-gmail/complete', autoConnect })
                    )
                );

                expect(mockReplaceUrl).not.toHaveBeenCalled();
                expect(mockCreateNotification).toHaveBeenCalledWith({
                    text: "Your address was connected. We're importing your emails.",
                });
                expect(setStatus).toHaveBeenLastCalledWith('idle');
            }
        );

        it('stays on the page after an automatic connection without a valid redirect', async () => {
            const { result } = setup();

            await act(() =>
                result.current.handleOAuthCallback(getCallback({ redirect: 'https://evil.example', autoConnect: true }))
            );

            expect(mockReplaceUrl).not.toHaveBeenCalled();
        });

        it('stays on the page when an automatic connection fails', async () => {
            mockConnectBYOEAddressWithCode.mockResolvedValue({ status: 'failure', reason: { type: 'unknown' } });
            const { result, setStatus } = setup();

            await act(() =>
                result.current.handleOAuthCallback(
                    getCallback({ redirect: 'protonmail://connect-gmail/complete', autoConnect: true })
                )
            );

            expect(mockReplaceUrl).not.toHaveBeenCalled();
            expect(result.current.error).toEqual({ type: 'unknown' });
            expect(setStatus).toHaveBeenLastCalledWith('idle');
        });
    });

    describe('account that is not a gmail.com address', () => {
        it('shows the dedicated prompt and reports the step that failed', async () => {
            mockConnectBYOEAddressWithCode.mockResolvedValue({
                status: 'failure',
                reason: { type: 'unsupported-account' },
            });
            const { result, setStatus } = setup();

            await act(() =>
                result.current.handleOAuthCallback({
                    type: 'code',
                    code: 'google-code',
                    state: { uid: 'uid', importEmails: true },
                })
            );

            expect(result.current.error).toEqual({ type: 'unsupported-account' });
            expect(mockTrackConnectFailed).toHaveBeenCalledWith('token-failed');
            expect(setStatus).toHaveBeenLastCalledWith('idle');
        });
    });

    describe('connection resumed after the page was loaded again', () => {
        const getResumedCallback = (
            state: Partial<OAuthRedirectState>
        ): Extract<OAuthCallbackResult, { type: 'resumed' }> => ({
            type: 'resumed',
            state: {
                uid: 'uid',
                importEmails: true,
                redirect: 'protonmail://connect-gmail/complete',
                autoConnect: true,
                ...state,
            },
        });

        beforeEach(() => {
            sessionStorage.clear();
        });

        it('hands the user back to the app when the interrupted connection created the address', async () => {
            const { result, setStatus } = setup();

            await act(() =>
                result.current.handleOAuthCallback(getResumedCallback({ knownAddressIDs: [disconnectedAddress.ID] }))
            );

            expect(mockReplaceUrl).toHaveBeenCalledWith(
                'protonmail://connect-gmail/complete?status=success&email=Alex%40gmail.com'
            );
            expect(mockTrackConnectSucceeded).toHaveBeenCalled();
            expect(setStatus).not.toHaveBeenCalledWith('idle');
            expect(mockConnectBYOEAddressWithCode).not.toHaveBeenCalled();
        });

        it.each([
            ['no new address', { knownAddressIDs: [disconnectedAddress.ID, connectedAddress.ID] }],
            ['no address snapshot', { knownAddressIDs: undefined }],
        ])('offers to try again from the page when there is %s', async (_, state) => {
            const { result, setStatus } = setup();

            await act(() => result.current.handleOAuthCallback(getResumedCallback(state)));

            expect(mockReplaceUrl).not.toHaveBeenCalled();
            expect(result.current.error).toEqual({ type: 'unknown' });
            expect(mockTrackConnectFailed).toHaveBeenCalledWith('unknown');
            expect(setStatus).toHaveBeenLastCalledWith('idle');
            expect(result.current.getLastImportEmails()).toBe(true);
        });

        it('leaves a reconnection on the page, without using any code', async () => {
            const { result, setStatus } = setup();

            await act(() =>
                result.current.handleOAuthCallback(getResumedCallback({ reconnectAddressID: disconnectedAddress.ID }))
            );

            expect(mockReconnectWithCode).not.toHaveBeenCalled();
            expect(result.current.error).toBeNull();
            expect(setStatus).toHaveBeenLastCalledWith('idle');
        });

        it('settles the attempt, so a later reload does not resume it again', async () => {
            storeOAuthRedirectState({ uid: 'uid', importEmails: true, sessionUID: 'session', knownAddressIDs: [] });
            const callback = readOAuthCallback(new URLSearchParams('code=google-code&state=uid'));
            mockConnectBYOEAddressWithCode.mockResolvedValue({ status: 'failure', reason: { type: 'unknown' } });
            const { result } = setup();

            if (callback.type !== 'code') {
                throw new Error('Expected an OAuth code callback');
            }
            await act(() => result.current.handleOAuthCallback(callback));

            expect(readOAuthCallback(new URLSearchParams('action=byoe-mobile'))).toEqual({ type: 'none' });
        });
    });
});
