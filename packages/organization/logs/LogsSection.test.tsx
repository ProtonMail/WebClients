import { MemoryRouter } from 'react-router-dom';

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { useOrganization } from '@proton/account/organization/hooks';
import { selectUserSentinel } from '@proton/account/recovery/sentinelSelectors';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useDispatch, useSelector } from '@proton/redux-shared-store/sharedProvider';
import { updateLogAuth } from '@proton/shared/lib/api/settings';
import { SETTINGS_LOG_AUTH_STATE, type UserSettings } from '@proton/shared/lib/interfaces/UserSettings';

import LogsSection from './LogsSection';

vi.mock('@proton/account/userSettings/hooks');
vi.mock('@proton/account/organization/hooks');
vi.mock('@proton/app-context/useApi');
vi.mock('@proton/redux-shared-store/sharedProvider');
// The list and the table have their own tests: stubs show what the section passes them
vi.mock('./LogsTable', () => ({
    __esModule: true,
    default: ({ logs, loading }: { logs: unknown[]; loading: boolean }) => (
        <div data-testid="logs-list">{loading ? 'Loading logs' : `${logs.length} logs`}</div>
    ),
}));
vi.mock('./LogsSentinelBanner', () => ({
    __esModule: true,
    default: ({ sentinelPath }: { sentinelPath?: string }) => <div>Sentinel banner to {sentinelPath}</div>,
}));
// The confirmation prompts render in the same container
vi.mock('react-dom', async () => ({
    ...(await vi.importActual('react-dom')),
    createPortal: (node: unknown) => node,
}));

const mockUseUserSettings = vi.mocked(useUserSettings);
const mockUseApi = vi.mocked(useApi);
const mockUseDispatch = vi.mocked(useDispatch);
const mockUseSelector = vi.mocked(useSelector);

const { ADVANCED, BASIC, DISABLE } = SETTINGS_LOG_AUTH_STATE;

const log = { Time: 1700000000, Description: 'Sign-in success', Status: 'success', IP: '1.1.1.1' };

interface SetupOptions {
    headingLevel?: 2 | 3;
    /** The organization's log policy is still loading */
    policyLoading?: boolean;
    logAuth?: SETTINGS_LOG_AUTH_STATE;
    sentinel?: boolean;
    enforced?: boolean;
    logs?: unknown[];
    sentinelPath?: string;
}

const setup = ({
    logAuth = BASIC,
    sentinel = false,
    enforced = false,
    logs = [log],
    sentinelPath,
    policyLoading = false,
    headingLevel,
}: SetupOptions = {}) => {
    mockUseUserSettings.mockReturnValue([
        {
            LogAuth: logAuth,
            HighSecurity: { Value: sentinel ? 1 : 0 },
            OrganizationPolicy: { Enforced: enforced ? 1 : 0 },
        } as unknown as UserSettings,
        false,
        undefined,
    ]);
    const api = vi.fn().mockImplementation(({ url }: { url: string }) => {
        if (url.includes('logs')) {
            return Promise.resolve({ Logs: logs, Total: logs.length });
        }
        return Promise.resolve({});
    });
    mockUseApi.mockReturnValue(api);
    const dispatch = vi.fn();
    mockUseDispatch.mockReturnValue(dispatch);
    mockUseSelector.mockImplementation((selector: unknown) =>
        selector === selectUserSentinel
            ? // Sentinel's state, organization included
              { value: sentinel ? 1 : 0, checked: sentinel, eligible: true }
            : // The account monitor setting that applies (selectEffectiveLogAuth): the organization's, basic, when
              // its log policy is enforced
              { value: enforced ? BASIC : logAuth, isEnforced: enforced, loading: policyLoading }
    );

    render(
        <MemoryRouter>
            <LogsSection sentinelPath={sentinelPath} headingLevel={headingLevel} />
        </MemoryRouter>
    );

    return { api, dispatch };
};

describe('LogsSection', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('shows the description with a link to learn more', async () => {
        setup();

        expect(
            screen.getByText(/Monitor and audit authentication attempts for all Proton services/)
        ).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Learn more' })).toHaveAttribute(
            'href',
            expect.stringContaining('/account-monitor')
        );
        await screen.findByText('1 logs');
    });

    it('shows only the monitor toggle and an empty state while the monitor is off', async () => {
        setup({ logAuth: DISABLE });

        expect(screen.getByLabelText('Account monitor')).not.toBeChecked();
        expect(screen.queryByLabelText('Enable detailed events')).not.toBeInTheDocument();
        expect(screen.getByText('No events yet. Enable account monitor to start loading events.')).toBeInTheDocument();
        expect(screen.queryByText('Security logs')).not.toBeInTheDocument();
    });

    it('shows the security logs with their actions while the monitor is on', async () => {
        setup();

        expect(screen.getByLabelText('Account monitor')).toBeChecked();
        expect(screen.getByLabelText('Enable detailed events')).not.toBeChecked();
        expect(screen.getByText('Records the IP addresses for each event')).toBeInTheDocument();
        expect(screen.getByText('Security logs')).toBeInTheDocument();
        expect(await screen.findByText('1 logs')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Wipe' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument();
    });

    it('puts the title and actions above the logs card, as on Session management', async () => {
        setup();

        const card = (await screen.findByTestId('logs-list')).parentElement as HTMLElement;
        expect(within(card).queryByRole('heading', { name: 'Security logs' })).not.toBeInTheDocument();
        expect(within(card).queryByRole('button', { name: 'Reload' })).not.toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Security logs' })).toBeInTheDocument();
    });

    it('shows the pagination at the bottom of the logs card when there is more than one page', async () => {
        setup({ logs: Array.from({ length: 11 }, () => log) });

        const card = (await screen.findByTestId('logs-list')).parentElement as HTMLElement;
        expect(within(card).getByRole('button', { name: 'Next' })).toBeInTheDocument();
        expect(within(card).getByRole('button', { name: 'Previous' })).toBeInTheDocument();
    });

    it('has no pagination when there is only one page', async () => {
        setup({ logs: Array.from({ length: 10 }, () => log) });

        await screen.findByText('10 logs');
        expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Previous' })).not.toBeInTheDocument();
    });

    it('loads the organization, and shows the logs as loading until its log policy is known', async () => {
        setup({ enforced: true, policyLoading: true });

        expect(useOrganization).toHaveBeenCalled();
        expect(await screen.findByText('Loading logs')).toBeInTheDocument();
    });

    it.each([
        ['its own page, by default', undefined, 2],
        ['a section titled with an h2', 3, 3],
    ] as const)('titles the security logs at the right level on %s', async (_case, headingLevel, expected) => {
        setup({ headingLevel });

        expect(await screen.findByRole('heading', { name: 'Security logs', level: expected })).toBeInTheDocument();
    });

    it('only offers to reload when there is no log to wipe or export', async () => {
        setup({ logs: [] });

        await screen.findByText('0 logs');
        expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Wipe' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Export' })).not.toBeInTheDocument();
    });

    it('describes what detailed events add with Sentinel', async () => {
        setup({ logAuth: ADVANCED, sentinel: true });

        expect(screen.getByLabelText('Enable detailed events')).toBeChecked();
        expect(
            screen.getByText('Track IP addresses, locations, internet provider, and suspicious activity')
        ).toBeInTheDocument();
        await screen.findByText('1 logs');
    });

    it('saves detailed events and updates the shared settings', async () => {
        const { api, dispatch } = setup();
        await screen.findByText('1 logs');

        fireEvent.click(screen.getByLabelText('Enable detailed events'));

        await waitFor(() =>
            expect(dispatch).toHaveBeenCalledWith(
                expect.objectContaining({ payload: { UserSettings: { LogAuth: ADVANCED } } })
            )
        );
        expect(api).toHaveBeenCalledWith(updateLogAuth(ADVANCED));
    });

    it('confirms before turning the monitor off, since that clears the history', async () => {
        const { api, dispatch } = setup();
        await screen.findByText('1 logs');

        fireEvent.click(screen.getByLabelText('Account monitor'));
        expect(api).not.toHaveBeenCalledWith(updateLogAuth(DISABLE));

        const confirm = await screen.findAllByRole('button', { name: 'Disable account monitor' });
        fireEvent.click(confirm[confirm.length - 1]);

        // The page reads the setting from the store: the empty state follows once it's updated
        await waitFor(() =>
            expect(dispatch).toHaveBeenCalledWith(
                expect.objectContaining({ payload: { UserSettings: { LogAuth: DISABLE } } })
            )
        );
        expect(api).toHaveBeenCalledWith(updateLogAuth(DISABLE));
    });

    it("shows the organization's logs without the user's toggles when its log policy applies", async () => {
        setup({ enforced: true, logAuth: DISABLE });

        expect(screen.queryByLabelText('Account monitor')).not.toBeInTheDocument();
        expect(screen.getByText('Security logs')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Wipe' })).not.toBeInTheDocument();
        await screen.findByText('1 logs');
    });

    describe('Sentinel banner', () => {
        it('shows the banner above the logs, with the Sentinel page to link to', async () => {
            setup({ sentinelPath: '/mail/security/sentinel' });
            await screen.findByText('1 logs');

            expect(screen.getByText('Sentinel banner to /mail/security/sentinel')).toBeInTheDocument();
        });

        it("has no banner when the organization's log policy applies", async () => {
            setup({ enforced: true });
            await screen.findByText('1 logs');

            expect(screen.queryByText(/Sentinel banner/)).not.toBeInTheDocument();
        });
    });
});
