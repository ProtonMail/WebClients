import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { useApi } from '@proton/app-context/useApi';
import { querySessions, revokeOtherSessions, revokeSession } from '@proton/shared/lib/api/auth';

import SessionsSection from './SessionsSection';
import type { Session } from './interface';

vi.mock('@proton/app-context/useApi');
vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: vi.fn() }),
}));
vi.mock('../../hooks/useAuthentication', () => ({
    __esModule: true,
    default: () => ({ getUID: () => 'current' }),
}));

// The confirmation prompt renders in the same container
vi.mock('react-dom', async () => ({
    ...(await vi.importActual('react-dom')),
    createPortal: (node: unknown) => node,
}));

const mockUseApi = vi.mocked(useApi);

const buildSession = (UID: string, overrides: Partial<Session> = {}) =>
    ({
        UID,
        ClientID: 'web-account',
        LocalizedClientName: 'Proton Account for web',
        CreateTime: 1700000000,
        Revocable: 1,
        ...overrides,
    }) as Session;

const setup = ({ sessions }: { sessions: Session[] }) => {
    const api = vi.fn().mockImplementation(({ url, method }: { url: string; method: string }) => {
        if (url === querySessions().url && method === querySessions().method) {
            // The API lists the oldest first; the section shows the most recent first
            return Promise.resolve({ Sessions: [...sessions].reverse() });
        }
        return Promise.resolve({});
    });
    mockUseApi.mockReturnValue(api);

    render(<SessionsSection />);

    return { api };
};

const getRow = (name: string) => screen.getByText(name).closest('[role="row"]') as HTMLElement;

const getRevokeButtons = (container: HTMLElement, appName: string) =>
    within(container).queryAllByRole('button', { name: `Revoke session of ${appName}` });

describe('SessionsSection', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('marks the current session, without a way to revoke it', async () => {
        setup({
            sessions: [
                buildSession('current'),
                buildSession('other', { LocalizedClientName: 'Proton Mail for Android' }),
            ],
        });

        await screen.findByText('Proton Account for web');
        const currentRow = getRow('Proton Account for web');
        // In the status column, and under the app name on small screens
        expect(within(currentRow).getAllByText('Current session').length).toBeGreaterThan(0);
        expect(within(currentRow).queryByRole('button')).not.toBeInTheDocument();
        // One button per row, also once rows stack
        expect(getRevokeButtons(getRow('Proton Mail for Android'), 'Proton Mail for Android')).toHaveLength(1);
    });

    it('asks to update the apps of sessions that cannot use post-quantum keys', async () => {
        setup({
            sessions: [
                buildSession('current', { PgpV6Capable: true }),
                buildSession('outdated', { LocalizedClientName: 'Some old Proton app', PgpV6Capable: false }),
                buildSession('unknown', { LocalizedClientName: 'Proton Mail for iOS' }),
            ],
        });

        await screen.findByText('Proton Account for web');
        const badgeText = 'Update app to enable PQC support';
        expect(within(getRow('Some old Proton app')).getAllByText(badgeText).length).toBeGreaterThan(0);
        expect(within(getRow('Proton Account for web')).queryByText(badgeText)).not.toBeInTheDocument();
        expect(within(getRow('Proton Mail for iOS')).queryByText(badgeText)).not.toBeInTheDocument();
    });

    it('is a table of sessions, so each value is announced with its column', async () => {
        setup({ sessions: [buildSession('current')] });

        await screen.findByText('Proton Account for web');
        expect(screen.getByRole('table', { name: 'Your sessions' })).toBeInTheDocument();
        expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
            'App',
            'Started at',
            'Status',
            'Action',
        ]);
    });

    it('waits for the list before showing rows', async () => {
        setup({ sessions: [buildSession('current')] });

        expect(await screen.findByText('Proton Account for web')).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Your sessions' })).toBeInTheDocument();
    });

    it('revokes another session and removes it from the list', async () => {
        const { api } = setup({
            sessions: [
                buildSession('current'),
                buildSession('other', { LocalizedClientName: 'Proton Mail for Android' }),
            ],
        });

        await screen.findByText('Proton Mail for Android');
        fireEvent.click(getRevokeButtons(document.body, 'Proton Mail for Android')[0]);

        await waitFor(() => expect(screen.queryByText('Proton Mail for Android')).not.toBeInTheDocument());
        expect(api).toHaveBeenCalledWith(revokeSession('other'));
    });

    it('has no revoke button for sessions that cannot be revoked', async () => {
        setup({
            sessions: [
                buildSession('current'),
                buildSession('locked', { LocalizedClientName: 'Proton VPN for Android', Revocable: 0 }),
            ],
        });

        expect(await screen.findByText('Proton VPN for Android')).toBeInTheDocument();
        expect(within(getRow('Proton VPN for Android')).queryByRole('button')).not.toBeInTheDocument();
    });

    it('offers no way to revoke other sessions when there are none', async () => {
        setup({ sessions: [buildSession('current')] });

        await screen.findByText('Proton Account for web');
        expect(screen.queryByRole('button', { name: 'Revoke all other sessions' })).not.toBeInTheDocument();
    });

    it('confirms before revoking all other sessions', async () => {
        const { api } = setup({
            sessions: [
                buildSession('current'),
                buildSession('other', { LocalizedClientName: 'Proton Mail for Android' }),
            ],
        });
        await screen.findByText('Proton Mail for Android');

        fireEvent.click(screen.getByRole('button', { name: 'Revoke all other sessions' }));
        expect(api).not.toHaveBeenCalledWith(revokeOtherSessions());

        const message = await screen.findByText('Do you want to revoke all other sessions than the current one?');
        const dialog = message.closest('.prompt') as HTMLElement;
        fireEvent.click(within(dialog).getByRole('button', { name: 'Revoke all other sessions' }));

        await waitFor(() => expect(screen.queryByText('Proton Mail for Android')).not.toBeInTheDocument());
        expect(api).toHaveBeenCalledWith(revokeOtherSessions());
        expect(screen.getByText('Proton Account for web')).toBeInTheDocument();
    });

    it('pages through more than 10 sessions', async () => {
        const sessions = [
            buildSession('current'),
            ...Array.from({ length: 11 }, (_, index) =>
                buildSession(`other-${index}`, { LocalizedClientName: `App ${index}` })
            ),
        ];
        setup({ sessions });

        expect(await screen.findByText('App 0')).toBeInTheDocument();
        // 12 sessions: 10 on the first page, after the header row
        expect(screen.getAllByRole('row')).toHaveLength(11);
        expect(screen.queryByText('App 10')).not.toBeInTheDocument();
    });

    it('does not show pagination with 10 sessions or fewer', async () => {
        setup({ sessions: [buildSession('current')] });

        await screen.findByText('Proton Account for web');
        expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    });
});
