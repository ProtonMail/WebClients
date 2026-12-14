import { MemoryRouter, Route } from 'react-router-dom';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { useUser } from '@proton/account/user/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { updateBreachEmailNotificationsState } from '@proton/shared/lib/api/breaches';
import { enableBreachAlert } from '@proton/shared/lib/api/settings';
import {
    DARK_WEB_MONITORING_ELIGIBILITY_STATE,
    DARK_WEB_MONITORING_EMAILS_STATE,
    DARK_WEB_MONITORING_STATE,
    type UserSettings,
} from '@proton/shared/lib/interfaces/UserSettings';
import { useFlag } from '@proton/unleash/useFlag';

import CredentialLeakSection from './CredentialLeakSection';

vi.mock('@proton/account/user/hooks');
vi.mock('@proton/account/userSettings/hooks');
vi.mock('@proton/app-context/useApi');
vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: vi.fn() }),
}));
vi.mock('@proton/unleash/useFlag');
vi.mock('@proton/redux-shared-store/sharedProvider');
vi.mock('../../hooks/useErrorHandler', () => ({ __esModule: true, default: () => vi.fn() }));
vi.mock('../../hooks/useActiveBreakpoint', () => ({
    __esModule: true,
    default: () => ({ viewportWidth: { '<=medium': false } }),
}));
// The list and the details have their own data needs: stubs show what the section passes them
vi.mock('./BreachesList', () => ({
    __esModule: true,
    default: ({ data }: { data: { name: string }[] }) => (
        <ul>
            {data.map(({ name }) => (
                <li key={name}>{name}</li>
            ))}
        </ul>
    ),
}));
vi.mock('./BreachInformationCard', () => ({
    __esModule: true,
    default: ({ breachData }: { breachData?: { name: string } }) => (
        <div data-testid="breach-details">{breachData?.name} details</div>
    ),
}));
// Its own tests cover the upgrade and the members' message
vi.mock('./DWMUpgrade', () => ({
    __esModule: true,
    default: () => <button type="button">Upgrade</button>,
}));
vi.mock('../../components/upsell/modals/DWMUpsellModal', () => ({
    __esModule: true,
    default: () => <div>Upsell modal</div>,
}));

const mockUseUser = vi.mocked(useUser);
const mockUseUserSettings = vi.mocked(useUserSettings);
const mockUseApi = vi.mocked(useApi);
const mockUseFlag = vi.mocked(useFlag);
const mockUseDispatch = vi.mocked(useDispatch);

const breach = {
    ID: 'breach-1',
    Name: 'LinkedIn breach',
    Email: 'user@proton.me',
    Severity: 0.8,
    CreatedAt: '2023-04-21',
    PublishedAt: '2023-04-21',
    Size: 1,
    PasswordLastChars: null,
    ExposedData: [],
    Actions: null,
    Source: { IsAggregated: false, Domain: 'linkedin.com', Category: null, Country: null },
    ResolvedState: 1,
};

interface SetupOptions {
    paid?: boolean;
    canPay?: boolean;
    enabled?: boolean;
    breaches?: (typeof breach)[];
    emailFlag?: boolean;
    search?: string;
    /** Defaults to `paid`: the backend's entitlement */
    eligible?: boolean;
    samples?: unknown[];
}

const setup = ({
    paid = true,
    canPay = true,
    enabled = true,
    breaches = [],
    emailFlag = true,
    search = '',
    eligible = paid,
    samples = [],
}: SetupOptions = {}) => {
    mockUseUser.mockReturnValue([{ isPaid: paid, hasPassLifetime: false, canPay }, false] as unknown as ReturnType<
        typeof useUser
    >);
    mockUseUserSettings.mockReturnValue([
        {
            BreachAlerts: {
                // The enums only name the "on" values; 0 is not eligible / off
                Eligible: eligible ? DARK_WEB_MONITORING_ELIGIBILITY_STATE.PAID : 0,
                Value: enabled ? DARK_WEB_MONITORING_STATE.ENABLED : 0,
                EmailNotifications: DARK_WEB_MONITORING_EMAILS_STATE.ENABLED,
            },
        } as unknown as UserSettings,
        false,
        undefined,
    ]);
    mockUseFlag.mockReturnValue(emailFlag);
    const api = vi.fn().mockImplementation(({ url }: { url: string }) => {
        if (url.endsWith('breaches')) {
            return Promise.resolve({
                Breaches: breaches,
                Samples: samples,
                IsEligible: eligible,
                Count: eligible ? breaches.length : samples.length,
            });
        }
        return Promise.resolve({});
    });
    mockUseApi.mockReturnValue(api);
    const dispatch = vi.fn();
    mockUseDispatch.mockReturnValue(dispatch);

    render(
        <MemoryRouter initialEntries={[`/security/breaches${search}`]}>
            <Route path="/security/breaches">
                <CredentialLeakSection />
            </Route>
        </MemoryRouter>
    );

    return { api, dispatch };
};

describe('CredentialLeakSection', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('invites to start monitoring when it is off, and keeps the email notifications setting', async () => {
        setup({ enabled: false });

        expect(await screen.findByText('Start monitoring the dark web')).toBeInTheDocument();
        expect(screen.getByLabelText('Enable Dark Web Monitoring')).not.toBeChecked();
        // Breach emails can reach eligible users with monitoring off
        expect(screen.getByLabelText('Enable email notifications')).toBeInTheDocument();
        expect(screen.getByText('Want to learn more?')).toBeInTheDocument();
    });

    it('does not load breaches while monitoring is off', async () => {
        const { api } = setup({ enabled: false });

        expect(await screen.findByText('Start monitoring the dark web')).toBeInTheDocument();
        expect(api).not.toHaveBeenCalledWith(expect.objectContaining({ url: expect.stringMatching(/breaches$/) }));
    });

    it('loads breaches once monitoring is turned on', async () => {
        const { api } = setup({ enabled: false });

        fireEvent.click(screen.getByLabelText('Enable Dark Web Monitoring'));

        await waitFor(() =>
            expect(api).toHaveBeenCalledWith(expect.objectContaining({ url: expect.stringMatching(/breaches$/) }))
        );
    });

    it('says no information was found when monitoring is on and there is no breach', async () => {
        setup();

        expect(await screen.findByText('No account information was found in any data breaches')).toBeInTheDocument();
        expect(screen.getByLabelText('Enable Dark Web Monitoring')).toBeChecked();
        expect(screen.getByLabelText('Enable email notifications')).toBeChecked();
        expect(screen.getByText('Want to learn more?')).toBeInTheDocument();
    });

    it('lists breaches with their details in the same card', async () => {
        setup({ breaches: [breach] });

        expect(await screen.findByText('LinkedIn breach')).toBeInTheDocument();
        expect(screen.getByTestId('breach-details')).toBeInTheDocument();
        expect(screen.queryByText('Start monitoring the dark web')).not.toBeInTheDocument();
        expect(screen.getByText('Want to learn more?')).toBeInTheDocument();
    });

    it('links its guides to the products they suggest', async () => {
        setup();

        expect(await screen.findByRole('link', { name: 'Get Proton VPN' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Get Proton Pass' })).toBeInTheDocument();
    });

    it('says where its data comes from, and that it is never shared', async () => {
        setup();

        expect(
            await screen.findByText(/Proton never shares your information with third parties\./)
        ).toBeInTheDocument();
        expect(screen.getByText(/Constella Intelligence/)).toBeInTheDocument();
    });

    it('turns monitoring on from the link in breach alert emails', async () => {
        const { api } = setup({ enabled: false, search: '?dwm-enable=true' });

        await waitFor(() => expect(api).toHaveBeenCalledWith(enableBreachAlert()));
    });

    it('updates the shared settings when monitoring is turned on, so the Security overview row follows', async () => {
        const { dispatch } = setup({ enabled: false });
        await screen.findByText('Start monitoring the dark web');

        fireEvent.click(screen.getByLabelText('Enable Dark Web Monitoring'));

        await waitFor(() =>
            expect(dispatch).toHaveBeenCalledWith(
                expect.objectContaining({ payload: { UserSettings: { BreachAlerts: { Value: 1 } } } })
            )
        );
    });

    it('updates the shared settings when email notifications are turned off', async () => {
        const { dispatch } = setup();
        await screen.findByText('No account information was found in any data breaches');

        fireEvent.click(screen.getByLabelText('Enable email notifications'));

        await waitFor(() =>
            expect(dispatch).toHaveBeenCalledWith(
                expect.objectContaining({ payload: { UserSettings: { BreachAlerts: { EmailNotifications: 0 } } } })
            )
        );
    });

    it('hides email notifications while the feature flag is off', async () => {
        setup({ emailFlag: false });

        await screen.findByText('No account information was found in any data breaches');
        expect(screen.queryByText('Enable email notifications')).not.toBeInTheDocument();
    });

    it('turns email notifications off from an unsubscribe link', async () => {
        const { api } = setup({ search: '?dwm-unsubscribe=true' });

        await waitFor(() => expect(api).toHaveBeenCalledWith(updateBreachEmailNotificationsState({ Enabled: false })));
    });

    it('turns email notifications off from an unsubscribe link while monitoring is off', async () => {
        const { api } = setup({ enabled: false, search: '?dwm-unsubscribe=true' });

        await waitFor(() => expect(api).toHaveBeenCalledWith(updateBreachEmailNotificationsState({ Enabled: false })));
    });

    it('has no email notifications setting for plans without monitoring', async () => {
        setup({ paid: false, enabled: false });

        await screen.findByText('Start monitoring the dark web');
        expect(screen.queryByText('Enable email notifications')).not.toBeInTheDocument();
    });

    it('shows plans without monitoring the same page as off, and opens the upsell from the toggle', async () => {
        setup({ paid: false, enabled: false });

        expect(await screen.findByText('Start monitoring the dark web')).toBeInTheDocument();
        const toggle = screen.getByLabelText('Enable Dark Web Monitoring');
        expect(toggle).not.toBeChecked();
        expect(screen.queryByText('Enable email notifications')).not.toBeInTheDocument();

        fireEvent.click(toggle);
        expect(screen.getByText('Upsell modal')).toBeInTheDocument();
    });

    it('offers an upgrade instead of the toggles to paid plans that do not include monitoring', async () => {
        setup({ paid: true, eligible: false, enabled: false });

        expect(await screen.findByText('Start monitoring the dark web')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Upgrade' })).toBeInTheDocument();
        expect(screen.queryByLabelText('Enable Dark Web Monitoring')).not.toBeInTheDocument();
        expect(screen.queryByText('Enable email notifications')).not.toBeInTheDocument();
    });

    it('tells plans without monitoring that their information was found in breaches', async () => {
        setup({
            paid: false,
            enabled: false,
            samples: [{ ID: 'sample', Name: 'LinkedIn', Email: 'user@proton.me', Source: { Domain: 'linkedin.com' } }],
        });

        expect(await screen.findByText(/LinkedIn/)).toBeInTheDocument();
        expect(screen.getByText('Start monitoring the dark web')).toBeInTheDocument();
    });

    it('disables the toggle, and says why, for members who cannot change the plan', async () => {
        setup({ paid: false, enabled: false, canPay: false });

        await screen.findByText('Start monitoring the dark web');
        expect(screen.getByLabelText(/Enable Dark Web Monitoring/)).toBeDisabled();
        expect(
            screen.getByText("Your plan doesn't include Dark Web Monitoring. Ask your administrator to upgrade.")
        ).toBeInTheDocument();
    });

    it('does not explain anything to those who can upgrade', async () => {
        setup({ paid: false, enabled: false });

        await screen.findByText('Start monitoring the dark web');
        expect(screen.queryByText(/Ask your administrator to upgrade/)).not.toBeInTheDocument();
    });
});
