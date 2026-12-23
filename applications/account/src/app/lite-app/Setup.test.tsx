import { render, screen, waitFor } from '@testing-library/react';

import {
    readOAuthCallback,
    settleOAuthCallback,
    storeOAuthRedirectState,
} from '@proton/activation/src/byoe/useOAuthRedirectFlow.helpers';
import { InvalidPersistentSessionError } from '@proton/shared/lib/authentication/error';

import Setup from './Setup';
import { SupportedActions } from './helper';

const mockLoadLocales = vi.fn();
const mockUserSettingsThunk = vi.fn();
const mockGetBrowserLocale = vi.fn();
const mockDispatch = vi.fn();
const mockResumeSession = vi.fn();
const mockConsumeFork = vi.fn();

vi.mock('@proton/shared/lib/authentication/persistedSessionHelper', () => ({
    resumeSession: (args: any) => mockResumeSession(args),
}));
vi.mock('@proton/shared/lib/authentication/fork/consume', () => ({
    consumeFork: (args: any) => mockConsumeFork(args),
}));

vi.mock('@proton/shared/lib/i18n/loadLocale', () => ({
    loadLocales: (args: any) => mockLoadLocales(args),
}));
vi.mock('@proton/shared/lib/i18n/helper', () => ({
    getBrowserLocale: () => mockGetBrowserLocale(),
}));
vi.mock('@proton/shared/lib/i18n/locales', () => ({ locales: {} }));
vi.mock('@proton/account/userSettings', () => ({
    userSettingsThunk: () => mockUserSettingsThunk,
}));
vi.mock('@proton/account/user', () => ({ userThunk: () => 'userThunk' }));
vi.mock('../private-app/store/hooks', () => ({
    useAccountDispatch: () => mockDispatch,
}));
vi.mock('../private-app/store/store', () => ({ extendStore: vi.fn() }));
vi.mock('../private-app/store/thunk', () => ({
    extraThunkArguments: {
        authentication: { login: vi.fn() },
        unleashClient: {},
        eventManager: {},
        api: vi.fn(),
    },
}));
vi.mock('@proton/account/bootstrap', () => ({
    createUnleash: vi.fn(),
    unleashReady: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@proton/account/eventLoop', () => ({ serverEvent: vi.fn() }));
vi.mock('@proton/app-context/useConfig', () => ({ useConfig: () => ({}) }));
vi.mock('@proton/components/hooks/useErrorHandler', () => ({
    default: () => vi.fn(),
}));
vi.mock('@proton/theme/useThemeQueryParameter', () => ({
    default: vi.fn(),
}));
vi.mock('@proton/components/containers/api/ApiProvider', () => ({
    default: ({ children }: any) => children,
}));
vi.mock('@proton/components/containers/eventManager/EventManagerProvider', () => ({
    default: ({ children }: any) => children,
}));
vi.mock('@proton/components/containers/modals/Children', () => ({
    default: () => null,
}));
vi.mock('@proton/components/containers/notifications/Children', () => ({
    default: () => null,
}));
vi.mock('@proton/components/containers/app/StandardLoadErrorPage', () => ({
    default: ({ errorMessage }: any) => <div>{errorMessage}</div>,
}));
vi.mock('@proton/unleash/UnleashFlagProviderWithToolbar', () => ({
    UnleashFlagProviderWithToolbar: ({ children }: any) => children,
}));
vi.mock('@proton/shared/lib/helpers/setupCryptoWorker', () => ({
    loadCryptoWorker: vi.fn(),
}));
vi.mock('@proton/shared/lib/eventManager/eventManager', () => ({
    default: () => ({ subscribe: vi.fn(), start: vi.fn() }),
}));
vi.mock('@proton/metrics/metricsInstance', () => ({
    default: { setReportMetrics: vi.fn() },
}));
vi.mock('@proton/shared/lib/helpers/sentry', () => ({
    setSentryEnabled: vi.fn(),
}));
vi.mock('@proton/shared/lib/helpers/metrics', () => ({
    setMetricsEnabled: vi.fn(),
}));
vi.mock('@proton/shared/lib/telemetry', () => ({
    telemetry: { init: vi.fn() },
}));
vi.mock('./broadcast', () => ({
    default: vi.fn(),
    MessageType: { LOADED: 'LOADED', ERROR: 'ERROR' },
}));

const renderSetup = (props: { language: string | null; action: SupportedActions | null }) =>
    render(
        <Setup api={vi.fn() as any} UID="uid" onLogin={vi.fn()} loader={<div>loader</div>} {...props}>
            <div>content</div>
        </Setup>
    );

const getRequestedLocale = async () => {
    await waitFor(() => expect(mockLoadLocales).toHaveBeenCalled());
    return mockLoadLocales.mock.calls[0][0].locale;
};

describe('Setup locale', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetBrowserLocale.mockReturnValue('fr-FR');
        mockDispatch.mockImplementation(async (thunk: unknown) => {
            if (thunk === mockUserSettingsThunk) {
                return mockUserSettingsThunk();
            }
            return {};
        });
        mockUserSettingsThunk.mockResolvedValue({ Locale: 'de_DE' });
    });

    it('uses the language asked for by the client first', async () => {
        renderSetup({ language: 'es_ES', action: SupportedActions.BYOEMobile });

        expect(await getRequestedLocale()).toBe('es_ES');
        expect(mockUserSettingsThunk).not.toHaveBeenCalled();
    });

    it('uses the locale of the account when the client asks for no language', async () => {
        renderSetup({ language: null, action: SupportedActions.BYOEMobile });

        expect(await getRequestedLocale()).toBe('de_DE');
    });

    it('falls back to the browser locale when the user settings cannot be read', async () => {
        mockUserSettingsThunk.mockRejectedValue(new Error('nope'));

        renderSetup({ language: null, action: SupportedActions.BYOEMobile });

        expect(await getRequestedLocale()).toBe('fr-FR');
    });

    it('falls back to the browser locale when the account has no locale', async () => {
        mockUserSettingsThunk.mockResolvedValue({ Locale: '' });

        renderSetup({ language: null, action: SupportedActions.BYOEMobile });

        expect(await getRequestedLocale()).toBe('fr-FR');
    });

    it('does not read the user settings of an action that does not support it', async () => {
        renderSetup({ language: null, action: SupportedActions.AccountSettings });

        expect(await getRequestedLocale()).toBe('fr-FR');
        expect(mockUserSettingsThunk).not.toHaveBeenCalled();
    });
});

describe('Setup after the OAuth redirect', () => {
    const noSessionError = 'No selector or JWT token found';

    const loadPage = (url: string, action = SupportedActions.BYOEMobile) => {
        window.history.replaceState({}, '', url);
        const onLogin = vi.fn();
        const { unmount } = render(
            <Setup
                api={vi.fn() as any}
                UID={undefined}
                onLogin={onLogin}
                loader={<div>loader</div>}
                action={action}
                language="en_US"
            >
                <div>content</div>
            </Setup>
        );
        return { onLogin, unmount };
    };

    const readCallback = () => {
        storeOAuthRedirectState({ uid: 'abc', importEmails: true, sessionUID: 'session', sessionLocalID: 0 });
        readOAuthCallback(new URLSearchParams('code=1&state=abc'));
    };

    beforeEach(() => {
        vi.clearAllMocks();
        sessionStorage.clear();
        mockDispatch.mockResolvedValue({});
        mockResumeSession.mockResolvedValue({ UID: 'session', localID: 0 });
    });

    afterEach(() => {
        window.history.replaceState({}, '', '/');
    });

    // Regression: the callback is single use, so a reload used to find no session and show an error
    it('resumes the session when the page is reloaded after the callback was read', async () => {
        readCallback();

        const { onLogin } = loadPage('/lite?action=byoe-mobile');

        await waitFor(() => expect(onLogin).toHaveBeenCalledWith('session'));
        expect(screen.queryByText(noSessionError)).toBeNull();
    });

    it('resumes the session when the same callback is opened again after it was read', async () => {
        readCallback();

        const { onLogin } = loadPage('/lite?action=byoe-mobile&code=1&state=abc');

        await waitFor(() => expect(onLogin).toHaveBeenCalledWith('session'));
        expect(screen.queryByText(noSessionError)).toBeNull();
    });

    it('keeps the user signed in when Google returns a new code for the same completed attempt', async () => {
        readCallback();
        settleOAuthCallback();

        const { onLogin } = loadPage('/lite?action=byoe-mobile&code=second-account&state=abc');

        await waitFor(() => expect(onLogin).toHaveBeenCalledWith('session'));
        expect(screen.queryByText(noSessionError)).toBeNull();
        expect(readOAuthCallback(new URLSearchParams(location.search))).toMatchObject({ type: 'replayed' });
    });

    it('does not resume the session for another action', async () => {
        readCallback();

        const { onLogin } = loadPage('/lite?action=account-settings', SupportedActions.AccountSettings);

        expect(await screen.findByText(noSessionError)).toBeInTheDocument();
        expect(onLogin).not.toHaveBeenCalled();
    });

    it('drops the session once it is invalid', async () => {
        readCallback();
        mockResumeSession.mockRejectedValue(new InvalidPersistentSessionError('Session invalid'));

        const { unmount } = loadPage('/lite?action=byoe-mobile');
        expect(await screen.findByText(/Session invalid/)).toBeInTheDocument();
        unmount();

        loadPage('/lite?action=byoe-mobile');
        expect(await screen.findByText(noSessionError)).toBeInTheDocument();
        expect(mockResumeSession).toHaveBeenCalledTimes(1);
    });

    it('keeps the session when resuming fails for another reason', async () => {
        readCallback();
        mockResumeSession.mockRejectedValueOnce(new Error('Offline'));

        const { unmount } = loadPage('/lite?action=byoe-mobile');
        expect(await screen.findByText('Offline')).toBeInTheDocument();
        unmount();

        const { onLogin } = loadPage('/lite?action=byoe-mobile');
        await waitFor(() => expect(onLogin).toHaveBeenCalledWith('session'));
    });

    it('drops the session when the page is opened with a new login', async () => {
        readCallback();
        mockConsumeFork.mockResolvedValue({ session: { UID: 'other' } });

        const { onLogin, unmount } = loadPage('/lite?action=byoe-mobile#selector=abc&sk=AAAA');
        await waitFor(() => expect(onLogin).toHaveBeenCalledWith('other'));
        unmount();

        loadPage('/lite?action=byoe-mobile');
        expect(await screen.findByText(noSessionError)).toBeInTheDocument();
        expect(mockResumeSession).not.toHaveBeenCalled();
    });
});
