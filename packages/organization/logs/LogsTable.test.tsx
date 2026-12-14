import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { type AuthLog, AuthLogStatus, ProtectionType } from '@proton/shared/lib/authlog/AuthLog';
import { SETTINGS_PROTON_SENTINEL_STATE } from '@proton/shared/lib/constants';
import { SETTINGS_LOG_AUTH_STATE } from '@proton/shared/lib/interfaces/UserSettings';

import LogsTable from './LogsTable';

const { ADVANCED, BASIC, DISABLE } = SETTINGS_LOG_AUTH_STATE;
const { ENABLED, DISABLED } = SETTINGS_PROTON_SENTINEL_STATE;

const buildLog = (overrides: Partial<AuthLog> = {}) =>
    ({
        Time: 1700000000,
        Description: 'Sign-in success',
        Status: 'success',
        AppVersion: 'android-vpn@3.0.3',
        Device: 'Xiaomi Redmi Note 6 Pro',
        IP: '172.92.14.203',
        Location: 'California, United States',
        InternetProvider: 'Wave Broadband',
        Protection: null,
        ProtectionDesc: 'Recovery verification',
        ...overrides,
    }) as AuthLog;

const setup = ({
    logs = [buildLog()],
    logAuth = BASIC,
    sentinel = DISABLED,
    loading = false,
    error = false,
    isB2B = false,
}: {
    logs?: AuthLog[];
    logAuth?: SETTINGS_LOG_AUTH_STATE;
    sentinel?: SETTINGS_PROTON_SENTINEL_STATE;
    loading?: boolean;
    error?: boolean;
    /** The organization enforces its log policy */
    isB2B?: boolean;
} = {}) => {
    return render(
        <>
            <h2 id="logs-heading">Security logs</h2>
            <LogsTable
                logs={logs}
                logAuth={logAuth}
                protonSentinel={sentinel}
                loading={loading}
                error={error}
                isB2B={isB2B}
                headingId="logs-heading"
            />
        </>
    );
};

describe('LogsTable', () => {
    it('is a table of security logs, so each value is announced with its column', () => {
        setup({ logAuth: ADVANCED, sentinel: ENABLED });

        const table = screen.getByRole('table', { name: 'Security logs' });
        expect(table).toBeInTheDocument();
        // Each header's text is followed by its info button's label
        expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
            'Event',
            expect.stringMatching(/^Device and app/),
            expect.stringMatching(/^IP, location and ISP/),
            expect.stringMatching(/^Protection/),
        ]);
        expect(screen.getAllByRole('row')).toHaveLength(2);
        // The e2e tests read the IP from its code element
        expect(screen.getByRole('code')).toHaveTextContent('172.92.14.203');
    });

    it('tells apart two identical attempts in the same second', () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        setup({ logs: [buildLog({ IP: '' }), buildLog({ IP: '' })] });

        expect(screen.getAllByRole('row')).toHaveLength(3);
        expect(consoleError).not.toHaveBeenCalledWith(expect.stringContaining('same key'), expect.anything());
        consoleError.mockRestore();
    });

    it('shows the event and app version, and hides the rest without detailed events or Sentinel', () => {
        setup();

        expect(screen.getByText('Sign-in success')).toBeInTheDocument();
        expect(screen.getByText('android-vpn 3.0.3')).toBeInTheDocument();
        expect(screen.queryByText('172.92.14.203')).not.toBeInTheDocument();
        expect(screen.queryByText('Xiaomi Redmi Note 6 Pro')).not.toBeInTheDocument();
        // Screen readers hear "Not recorded" for each hidden value
        expect(screen.getAllByText('Not recorded')).toHaveLength(3);
        // What to turn on is a tooltip on the hidden IP, not a note in the card
        expect(screen.queryByText('Enable detailed events to see the IP address')).not.toBeInTheDocument();
    });

    it('says on hover of the hidden IP to enable detailed events', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
        setup();

        // Event, device, IP and protection
        const [, , ipCell] = screen.getAllByRole('cell');
        await user.hover(within(ipCell).getByText('Not recorded').parentElement as HTMLElement);
        act(() => {
            vi.advanceTimersByTime(1000);
        });

        expect(screen.getByText('Enable detailed events to see the IP address')).toBeInTheDocument();
        vi.useRealTimers();
    });

    it('says on hover of the hidden protection to enable Sentinel', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
        setup({ logAuth: ADVANCED });

        // Event, device, IP and protection
        const [, , , protectionCell] = screen.getAllByRole('cell');
        await user.hover(within(protectionCell).getByText('Not recorded').parentElement as HTMLElement);
        act(() => {
            vi.advanceTimersByTime(1000);
        });

        expect(screen.getByText('Enable Proton Sentinel to see this information')).toBeInTheDocument();
        vi.useRealTimers();
    });

    it("doesn't ask to enable detailed events when the organization enforces its log policy", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
        setup({ isB2B: true });

        // Event, device, IP and protection
        const [, , ipCell] = screen.getAllByRole('cell');
        await user.hover(within(ipCell).getByText('Not recorded').parentElement as HTMLElement);
        act(() => {
            vi.advanceTimersByTime(1000);
        });

        expect(screen.queryByText('Enable detailed events to see the IP address')).not.toBeInTheDocument();
        vi.useRealTimers();
    });

    it('adds no tab stop per hidden value', () => {
        setup();

        screen.getAllByText('Not recorded').forEach((label) => {
            expect(label.closest('[tabindex]')).toBeNull();
        });
    });

    it('shows the IP with detailed events, but not where it is without Sentinel', () => {
        setup({ logAuth: ADVANCED });

        expect(screen.getByText('172.92.14.203')).toBeInTheDocument();
        expect(screen.queryByText('California, United States')).not.toBeInTheDocument();
        // Device, location and ISP, and protection
        expect(screen.getAllByText('Not recorded')).toHaveLength(3);
        expect(screen.queryByText('Enable detailed events to see the IP address')).not.toBeInTheDocument();
    });

    it('shows only a dash, without the hidden location, for an event with no IP', () => {
        setup({ logAuth: ADVANCED, logs: [buildLog({ IP: '' })] });

        expect(screen.getByText('-')).toBeInTheDocument();
        // Device and protection only: there's no location to hide without an IP
        expect(screen.getAllByText('Not recorded')).toHaveLength(2);
    });

    describe('protection, with Sentinel', () => {
        const getProtectionCell = () => screen.getAllByRole('cell')[3];

        it('shows what Sentinel did, with its shield', () => {
            setup({
                logAuth: ADVANCED,
                sentinel: ENABLED,
                logs: [buildLog({ ProtectionDesc: 'Recovery verification' })],
            });
            expect(within(getProtectionCell()).getByText('Recovery verification')).toBeInTheDocument();
        });

        it.each([
            ['no protection applied', { Protection: null, ProtectionDesc: null }],
            ['an event judged safe', { Protection: ProtectionType.OK, ProtectionDesc: 'Protected' }],
        ])('shows nothing for %s', (_case, overrides) => {
            setup({ logAuth: ADVANCED, sentinel: ENABLED, logs: [buildLog(overrides)] });
            // Only the column's name, shown when rows stack
            expect(getProtectionCell()).toHaveTextContent(/^Protection$/);
        });

        it('shows a blocked attempt in red', () => {
            setup({
                logAuth: ADVANCED,
                sentinel: ENABLED,
                logs: [buildLog({ Protection: ProtectionType.BLOCKED, ProtectionDesc: 'Blocked' })],
            });
            expect(within(getProtectionCell()).getByText('Blocked').parentElement).toHaveClass('color-danger');
        });

        it('keeps other protections out of red, even for a failed attempt', () => {
            setup({
                logAuth: ADVANCED,
                sentinel: ENABLED,
                logs: [buildLog({ Status: AuthLogStatus.Failure, ProtectionDesc: 'Recovery verification' })],
            });
            expect(within(getProtectionCell()).getByText('Recovery verification').parentElement).not.toHaveClass(
                'color-danger'
            );
        });
    });

    it('shows everything with detailed events and Sentinel', () => {
        setup({ logAuth: ADVANCED, sentinel: ENABLED });

        expect(screen.getByText('Xiaomi Redmi Note 6 Pro')).toBeInTheDocument();
        expect(screen.getByText('California, United States')).toBeInTheDocument();
        expect(screen.getByText('Wave Broadband')).toBeInTheDocument();
        expect(screen.getByText('Recovery verification')).toBeInTheDocument();
        expect(screen.queryByText('Not recorded')).not.toBeInTheDocument();
    });

    it('marks failed attempts that Sentinel reports', () => {
        setup({
            logAuth: ADVANCED,
            sentinel: ENABLED,
            logs: [buildLog({ Status: AuthLogStatus.Failure, ProtectionDesc: 'Blocked' })],
        });

        // jsdom doesn't resolve CSS variables in toHaveStyle
        expect(screen.getByText('Blocked').closest('[role="row"]')?.getAttribute('style')).toContain(
            '--signal-danger-minor-2'
        );
    });

    it('names each column inside its cell, for small screens where the header row is hidden', () => {
        setup();

        const [eventCell, ...otherCells] = screen.getAllByRole('cell');
        // The event cell needs no name: its icon and description say what it is
        expect(within(eventCell).queryByText('Event')).not.toBeInTheDocument();
        // The table's stacked layout shows these only once rows stack
        expect(otherCells.map((cell) => cell.querySelector('.show-when-stacked')?.textContent)).toEqual([
            'Device and app',
            'IP, location and ISP',
            'Protection',
        ]);
        // Each hidden value sits in the cell named after the column it hides
        otherCells.forEach((cell) => {
            expect(within(cell).getByText('Not recorded')).toBeInTheDocument();
        });
    });

    it("asks members to turn to their administrator when the organization's monitor is off", () => {
        setup({ logs: [], logAuth: DISABLE, isB2B: true });
        expect(screen.getByText('Ask your administrator to enable Account monitor.')).toBeInTheDocument();
    });

    it('says when there is no log yet, or that they failed to load', () => {
        const { unmount } = setup({ logs: [] });
        expect(screen.getByText('No logs yet.')).toBeInTheDocument();
        unmount();

        setup({ logs: [], error: true });
        expect(screen.getByText('Failed to fetch logs.')).toBeInTheDocument();
    });

    it('shows the loader, not a message, while loading', () => {
        setup({ logs: [], logAuth: DISABLE, isB2B: true, loading: true });
        expect(screen.queryByText('Ask your administrator to enable Account monitor.')).not.toBeInTheDocument();
        expect(screen.getByTestId('security-logs')).toBeInTheDocument();
    });
});
