import { MemoryRouter } from 'react-router-dom';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { updateLogAuth } from '@proton/shared/lib/api/settings';
import { APPS } from '@proton/shared/lib/constants';
import { SETTINGS_LOG_AUTH_STATE, type UserSettings } from '@proton/shared/lib/interfaces/UserSettings';

import { SentinelSection } from './SentinelSection';
import { useSentinel } from './useSentinel';
import { useSentinelUpgrade } from './useSentinelUpgrade';

vi.mock('./useSentinel');
vi.mock('./useSentinelUpgrade');
vi.mock('@proton/theme/ThemeProvider', () => ({
    useTheme: () => ({ information: { dark: false } }),
}));
vi.mock('@proton/account/userSettings/hooks');
vi.mock('@proton/app-context/useApi');
vi.mock('@proton/redux-shared-store/sharedProvider');

const mockUseSentinel = vi.mocked(useSentinel);
const mockUseSentinelUpgrade = vi.mocked(useSentinelUpgrade);
const mockUseUserSettings = vi.mocked(useUserSettings);
const mockUseApi = vi.mocked(useApi);
const mockUseDispatch = vi.mocked(useDispatch);

interface SetupOptions {
    variant?: 'user' | 'organization';
    eligible?: boolean;
    checked?: boolean;
    logAuth?: SETTINGS_LOG_AUTH_STATE;
    logPolicyEnforced?: boolean;
    canUpgrade?: boolean;
    accountMonitorPath?: string;
    enforcedByOrganization?: boolean;
    /** The query string, e.g. from a link in an email */
    search?: string;
}

const setup = ({
    variant = 'user',
    eligible = true,
    checked = false,
    logAuth = SETTINGS_LOG_AUTH_STATE.BASIC,
    logPolicyEnforced = false,
    canUpgrade = true,
    accountMonitorPath = '/mail/security/logs',
    enforcedByOrganization = false,
    search = '',
}: SetupOptions = {}) => {
    const setSentinel = vi.fn();
    const setNotificationEmails = vi.fn();
    mockUseSentinel.mockReturnValue({
        state: { loading: false, eligible, checked, enforcedByOrganization, notificationEmails: 1 },
        loadingSentinel: false,
        setSentinel,
        setNotificationEmails,
        loadingNotifications: false,
    } as unknown as ReturnType<typeof useSentinel>);
    const upgrade = vi.fn();
    mockUseSentinelUpgrade.mockReturnValue({ canUpgrade, upgrade, loading: false });
    mockUseUserSettings.mockReturnValue([
        { LogAuth: logAuth, OrganizationPolicy: { Enforced: logPolicyEnforced ? 1 : 0 } } as unknown as UserSettings,
        false,
        undefined,
    ]);
    const api = vi.fn().mockResolvedValue({});
    mockUseApi.mockReturnValue(api);
    const dispatch = vi.fn();
    mockUseDispatch.mockReturnValue(dispatch);

    render(
        <MemoryRouter initialEntries={[`/security/sentinel${search}`]}>
            <SentinelSection app={APPS.PROTONACCOUNT} variant={variant} accountMonitorPath={accountMonitorPath} />
        </MemoryRouter>
    );

    return { upgrade, api, dispatch, setSentinel, setNotificationEmails };
};

describe('SentinelSection', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('offers Sentinel, and says how to start tracking, when it is off', () => {
        setup({ checked: false });

        expect(screen.getByLabelText('Enable Proton Sentinel')).not.toBeChecked();
        expect(
            screen.getByText('To start tracking detailed account activity, enable Proton Sentinel.')
        ).toBeInTheDocument();
        expect(screen.queryByText('Enable detailed events')).not.toBeInTheDocument();
    });

    it('offers detailed events and email notifications once Sentinel is on', () => {
        setup({ checked: true });

        expect(screen.getByLabelText('Enable detailed events')).not.toBeChecked();
        expect(
            screen.getByText('Track IP addresses, locations, internet provider, and suspicious activity')
        ).toBeInTheDocument();
        // Until a dedicated notifications page takes them over
        expect(screen.getByLabelText('Enable email notifications')).toBeChecked();
    });

    it('leaves email notifications to the organization when it manages Sentinel', () => {
        setup({ checked: true, enforcedByOrganization: true });

        expect(screen.queryByText('Enable email notifications')).not.toBeInTheDocument();
    });

    it('links to the account monitor once Sentinel is on', () => {
        setup({ checked: true });

        expect(screen.getByRole('link', { name: 'Account monitor' })).toHaveAttribute('href', '/mail/security/logs');
    });

    it('names the account monitor without a link when that page is not available', () => {
        setup({ checked: true, accountMonitorPath: '' });

        expect(screen.getByText(/Your account activity is visible in the Account monitor/)).toBeInTheDocument();
        expect(screen.queryByRole('link', { name: 'Account monitor' })).not.toBeInTheDocument();
    });

    it('shows detailed logs as on when they already are', () => {
        setup({ checked: true, logAuth: SETTINGS_LOG_AUTH_STATE.ADVANCED });

        expect(screen.getByLabelText('Enable detailed events')).toBeChecked();
    });

    it('saves detailed logs, and updates the shared settings so other pages see it', async () => {
        const { api, dispatch } = setup({ checked: true });

        fireEvent.click(screen.getByLabelText('Enable detailed events'));

        await waitFor(() => expect(dispatch).toHaveBeenCalled());
        expect(api).toHaveBeenCalledWith(updateLogAuth(SETTINGS_LOG_AUTH_STATE.ADVANCED));
        expect(dispatch).toHaveBeenCalledWith(
            expect.objectContaining({ payload: { UserSettings: { LogAuth: SETTINGS_LOG_AUTH_STATE.ADVANCED } } })
        );
    });

    it('does not offer detailed logs while the account monitor is off, as that would turn it on', () => {
        setup({ checked: true, logAuth: SETTINGS_LOG_AUTH_STATE.DISABLE });

        expect(screen.queryByText('Enable detailed events')).not.toBeInTheDocument();
    });

    it('does not offer detailed logs when an organization enforces its log policy', () => {
        setup({ checked: true, logPolicyEnforced: true });

        expect(screen.queryByText('Enable detailed events')).not.toBeInTheDocument();
    });

    it('invites users whose plan does not include Sentinel to upgrade', () => {
        const { upgrade } = setup({ eligible: false });

        expect(screen.getByText('Upgrade your plan to get Proton Sentinel')).toBeInTheDocument();
        // One line only, without the list of plans that include it
        expect(screen.queryByText(/to get access to Proton Sentinel/)).not.toBeInTheDocument();
        expect(screen.queryByLabelText('Enable Proton Sentinel')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));
        expect(upgrade).toHaveBeenCalledTimes(1);
    });

    it('asks users who cannot change the plan to contact their admin', () => {
        setup({ eligible: false, canUpgrade: false });

        expect(screen.getByText(/Contact your admin to gain access/)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Upgrade' })).not.toBeInTheDocument();
    });

    // Links in Sentinel emails redirect to the Sentinel page with these parameters
    describe('email links', () => {
        it('turns Sentinel on from the activation email link', async () => {
            const { setSentinel } = setup({ checked: false, search: '?enable-sentinel=true' });

            await waitFor(() => expect(setSentinel).toHaveBeenCalledWith(true));
        });

        it('turns the summary emails off from their unsubscribe link', async () => {
            const { setNotificationEmails } = setup({
                checked: true,
                search: '?sentinel-unsubscribe=true',
            });

            await waitFor(() => expect(setNotificationEmails).toHaveBeenCalledWith(false));
        });
    });

    describe('organization variant, in the organization settings and Console', () => {
        it('offers only the toggle once Sentinel is on: no detailed events, emails or account activity', () => {
            setup({ variant: 'organization', checked: true });

            expect(screen.getByLabelText('Enable Proton Sentinel')).toBeChecked();
            expect(screen.queryByText('Enable detailed events')).not.toBeInTheDocument();
            expect(screen.queryByText('Enable email notifications')).not.toBeInTheDocument();
            expect(screen.queryByText(/Your account activity is visible/)).not.toBeInTheDocument();
        });

        it('shows the toggle as a plain row, without a card, like the other sections on those pages', () => {
            setup({ variant: 'organization', checked: true });

            expect(screen.getByLabelText('Enable Proton Sentinel').closest('.DashboardCard')).toBeNull();
        });

        it('keeps the narrow width of the sections around it', () => {
            setup({ variant: 'organization', checked: true });

            // SettingsSection's max width; jsdom doesn't resolve the CSS variable in toHaveStyle
            const section = screen.getByLabelText('Enable Proton Sentinel').closest('.max-w-custom');
            expect(section?.getAttribute('style')).toContain('--max-w-custom: 46em');
        });

        it('puts the toggle right after its label, like the other rows on those pages', () => {
            setup({ variant: 'organization', checked: true });

            expect(screen.getByLabelText('Enable Proton Sentinel').closest('.settings-layout')).not.toBeNull();
        });

        it("keeps a user's own toggles in a card", () => {
            setup({ checked: true });

            expect(screen.getByLabelText('Enable Proton Sentinel').closest('.DashboardCard')).not.toBeNull();
        });

        it('invites organizations whose plan does not include Sentinel to upgrade', () => {
            setup({ variant: 'organization', eligible: false });

            expect(screen.getByText('Upgrade your plan to get Proton Sentinel')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Upgrade' })).toBeInTheDocument();
        });
    });
});
