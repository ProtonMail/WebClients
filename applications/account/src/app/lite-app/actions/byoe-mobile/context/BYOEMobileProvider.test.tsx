import type { PropsWithChildren } from 'react';

import { act, renderHook } from '@testing-library/react';

import {
    type OAuthCallbackResult,
    readOAuthCallback,
    settleOAuthCallback,
    storeOAuthRedirectState,
} from '@proton/activation/src/byoe/useOAuthRedirectFlow.helpers';

import { BYOEMobileProvider, useBYOEMobile } from './BYOEMobileProvider';

const mockStartOAuthFlow = vi.fn();
const mockHandleOAuthCallback = vi.fn();
const mockGetCallback = vi.fn<() => OAuthCallbackResult>();

vi.mock('@proton/activation/src/byoe/useOAuthRedirectFlow', () => ({
    useOAuthRedirectFlow: () => ({
        callback: mockGetCallback(),
        redirectUri: 'https://account.proton.me/lite?action=byoe-mobile',
        startOAuthFlow: mockStartOAuthFlow,
    }),
}));
vi.mock('@proton/activation/src/byoe/useBYOEGating', () => ({
    useBYOEGating: () => ({ isLoadingGating: false, checkGating: () => 'ok' }),
}));
vi.mock('@proton/activation/src/hooks/useBYOEAddresses', () => ({ useBYOEAddresses: () => ({ addresses: [] }) }));
vi.mock('@proton/activation/src/telemetry/accountImportFlow', () => ({
    getAccountImportBYOEStartedAt: vi.fn(),
    resumeAccountImportBYOE: vi.fn(),
    trackAccountImportBYOESignInClicked: vi.fn(),
    trackAccountImportBYOEStarted: vi.fn(),
}));
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification: vi.fn() }) }));
vi.mock('@proton/components/hooks/useAuthentication', () => ({
    default: () => ({ UID: 'proton-session', localID: 0 }),
}));
vi.mock('../telemetry/useBYOEMobileTelemetry', () => ({
    useBYOEMobileTelemetry: () => ({ trackSettingsView: vi.fn(), trackConnectStarted: vi.fn(), isLoading: false }),
}));
vi.mock('./useBYOEMobileConnection', () => ({
    useBYOEMobileConnection: () => ({ handleOAuthCallback: mockHandleOAuthCallback }),
}));

const redirect = 'protonmail://connect-gmail/complete';
const originalAttempt = {
    uid: 'original-attempt',
    sessionUID: 'proton-session',
    sessionLocalID: 0,
    autoConnect: true,
    importEmails: false,
    redirect,
};

const setup = (callback: OAuthCallbackResult) => {
    mockGetCallback.mockReturnValue(callback);
    const wrapper = ({ children }: PropsWithChildren) => (
        <BYOEMobileProvider redirect={redirect} initialSearchParams={new URLSearchParams('action=byoe-mobile')}>
            {children}
        </BYOEMobileProvider>
    );
    return renderHook(useBYOEMobile, { wrapper });
};

describe('BYOEMobileProvider native handoff', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        sessionStorage.clear();
    });

    it('keeps the native handoff when Connect starts a fresh attempt after a replayed callback', () => {
        storeOAuthRedirectState(originalAttempt);
        readOAuthCallback(new URLSearchParams('code=first&state=original-attempt'));
        settleOAuthCallback();
        const callback = readOAuthCallback(new URLSearchParams('code=second&state=original-attempt'));
        const { result } = setup(callback);

        expect(result.current.status).toBe('idle');
        expect(result.current.defaultImportEmails).toBe(false);
        expect(mockHandleOAuthCallback).not.toHaveBeenCalled();
        expect(mockStartOAuthFlow).not.toHaveBeenCalled();

        act(() => result.current.startOAuthFlowIfAllowed(false));

        expect(mockStartOAuthFlow).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ autoConnect: true, importEmails: false, redirect })
        );
    });

    it('keeps a manual connection from Settings in the web view', () => {
        const { result } = setup({ type: 'none' });

        act(() => result.current.startOAuthFlowIfAllowed(true));

        expect(mockStartOAuthFlow).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ autoConnect: false }));
    });

    it('does not inherit the handoff from a different Proton session', () => {
        const { result } = setup({
            type: 'replayed',
            state: { ...originalAttempt, sessionUID: 'other-session' },
        });

        act(() => result.current.startOAuthFlowIfAllowed(true));

        expect(mockStartOAuthFlow).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ autoConnect: false }));
    });
});
