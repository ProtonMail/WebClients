import { MemoryRouter } from 'react-router-dom';

import { render, screen, waitFor } from '@testing-library/react';
import type { Mock } from 'vitest';

import { useApi } from '@proton/app-context/useApi';
import { useSelector } from '@proton/redux-shared-store/sharedProvider';
import { queryLogs } from '@proton/shared/lib/api/logs';
import { SETTINGS_LOG_AUTH_STATE } from '@proton/shared/lib/interfaces/UserSettings';

import LogsNavItem from './LogsNavItem';

// The effective setting (selectEffectiveLogAuth), which counts an organization's enforced policy
vi.mock('@proton/redux-shared-store/sharedProvider');
vi.mock('@proton/app-context/useApi');

const mockUseApi = vi.mocked(useApi);
const mockUseSelector = vi.mocked(useSelector);

// A date outside the current year, so the formatted date includes the year whatever day the test runs
const LAST_EVENT_TIME = Date.UTC(2024, 9, 2, 12) / 1000;

interface SetupOptions {
    /** The setting that applies: the organization's when its log policy is enforced */
    logAuth?: SETTINGS_LOG_AUTH_STATE;
    loading?: boolean;
    api?: Mock;
}

const setup = ({
    logAuth = SETTINGS_LOG_AUTH_STATE.BASIC,
    loading = false,
    api = vi.fn().mockResolvedValue({ Logs: [{ Time: LAST_EVENT_TIME }] }),
}: SetupOptions = {}) => {
    mockUseSelector.mockReturnValue({ value: logAuth, isEnforced: false, loading });
    mockUseApi.mockReturnValue(api);

    render(
        <MemoryRouter>
            <LogsNavItem to="/security/logs" title="Account monitor and security logs" />
        </MemoryRouter>
    );

    return { api };
};

describe('LogsNavItem', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('is off, and does not request logs, when logging is off', () => {
        const { api } = setup({ logAuth: SETTINGS_LOG_AUTH_STATE.DISABLE });

        expect(screen.getByText('Off')).toBeInTheDocument();
        expect(api).not.toHaveBeenCalled();
    });

    it.each([SETTINGS_LOG_AUTH_STATE.BASIC, SETTINGS_LOG_AUTH_STATE.ADVANCED])(
        'shows the date of the latest event with logging level %i',
        async (logAuth) => {
            setup({ logAuth });

            expect(await screen.findByText(/Last event/)).toHaveTextContent('Last event Oct 2, 2024');
        }
    );

    it('leaves the year out for an event this year', async () => {
        const thisYear = new Date().getFullYear();
        // Earlier this year, or today on January 1st: the row shows the date either way
        const time = new Date(thisYear, 0, 1, 12).getTime() / 1000;
        setup({ api: vi.fn().mockResolvedValue({ Logs: [{ Time: time }] }) });

        expect((await screen.findByText(/Last event/)).textContent).toBe('Last event Jan 1');
    });

    it('requests only the latest event, without error notifications', async () => {
        const { api } = setup();

        await screen.findByText(/Last event/);
        expect(api).toHaveBeenCalledTimes(1);
        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({
                ...queryLogs({ Page: 0, PageSize: 1 }),
                silence: true,
            })
        );
    });

    it('says when there are no events yet', async () => {
        setup({ api: vi.fn().mockResolvedValue({ Logs: [] }) });

        expect(await screen.findByText('No events yet')).toBeInTheDocument();
    });

    it('shows a placeholder until the latest event arrives', async () => {
        setup();

        expect(screen.getByTestId('skeleton-loader')).toBeInTheDocument();
        await screen.findByText(/Last event/);
        expect(screen.queryByTestId('skeleton-loader')).not.toBeInTheDocument();
    });

    it('shows no date, and no placeholder, when the request fails', async () => {
        setup({ api: vi.fn().mockRejectedValue(new Error('Network error')) });

        await waitFor(() => expect(screen.queryByTestId('skeleton-loader')).not.toBeInTheDocument());
        expect(screen.queryByText(/Last event|No events/)).not.toBeInTheDocument();
        expect(screen.getByRole('link')).toHaveAttribute('href', '/security/logs');
    });

    it('waits for user settings before choosing what to show', () => {
        const { api } = setup({ loading: true });

        expect(screen.getByTestId('skeleton-loader')).toBeInTheDocument();
        expect(api).not.toHaveBeenCalled();
    });
});
