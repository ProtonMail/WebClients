import { MemoryRouter } from 'react-router-dom';

import { render, screen, waitFor } from '@testing-library/react';
import type { Mock } from 'vitest';

import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { getUnreadBreachesCount } from '@proton/shared/lib/api/breaches';
import type { UserSettings } from '@proton/shared/lib/interfaces/UserSettings';

import BreachesNavItem from './BreachesNavItem';

vi.mock('@proton/account/userSettings/hooks');
vi.mock('@proton/app-context/useApi');

const mockUseApi = vi.mocked(useApi);
const mockUseUserSettings = vi.mocked(useUserSettings);

interface SetupOptions {
    eligible?: boolean;
    monitoring?: boolean;
    loading?: boolean;
    api?: Mock;
}

const withCount = (count: number) => vi.fn().mockResolvedValue({ Count: count, Refresh: false });

const setup = ({ eligible = true, monitoring = true, loading = false, api = withCount(0) }: SetupOptions = {}) => {
    const userSettings = { BreachAlerts: { Eligible: eligible ? 1 : 0, Value: monitoring ? 1 : 0 } } as UserSettings;
    mockUseUserSettings.mockReturnValue([userSettings, loading, undefined]);
    mockUseApi.mockReturnValue(api);

    render(
        <MemoryRouter>
            <BreachesNavItem to="/security/breaches" title="Dark Web Monitoring" />
        </MemoryRouter>
    );

    return { api };
};

describe('BreachesNavItem', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('is off, and does not load the breach count, when monitoring is off', () => {
        const { api } = setup({ monitoring: false });

        expect(screen.getByText('Off')).toBeInTheDocument();
        expect(api).not.toHaveBeenCalled();
    });

    it.each([
        ['never turned it on', false],
        ['turned it on before a downgrade', true],
    ])('invites users whose plan does not include monitoring to activate it, even if they %s', (_case, monitoring) => {
        const { api } = setup({ eligible: false, monitoring });

        expect(screen.getByText('Activate')).toBeInTheDocument();
        expect(screen.queryByText('On')).not.toBeInTheDocument();
        expect(screen.queryByText('Off')).not.toBeInTheDocument();
        expect(api).not.toHaveBeenCalled();
        // The row still opens the subpage, which offers the upgrade
        expect(screen.getByRole('link')).toHaveAttribute('href', '/security/breaches');
    });

    it('is off, without an upsell, when an eligible user has monitoring off', () => {
        setup({ eligible: true, monitoring: false });

        expect(screen.getByText('Off')).toBeInTheDocument();
        expect(screen.queryByText('Activate')).not.toBeInTheDocument();
    });

    it('loads the unread breach count without error notifications', async () => {
        const { api } = setup({ api: withCount(3) });

        await screen.findByText('3 data breaches');
        expect(api).toHaveBeenCalledWith(expect.objectContaining({ ...getUnreadBreachesCount(), silence: true }));
    });

    it('shows the number of unread breaches next to On', async () => {
        setup({ api: withCount(3) });

        expect(screen.getByText('On')).toBeInTheDocument();
        expect(await screen.findByText('3 data breaches')).toBeInTheDocument();
    });

    it('uses the singular for a single breach', async () => {
        setup({ api: withCount(1) });

        expect(await screen.findByText('1 data breach')).toBeInTheDocument();
    });

    it('shows only On when there are no unread breaches', async () => {
        const { api } = setup({ api: withCount(0) });

        await waitFor(() => expect(api).toHaveBeenCalled());
        await api.mock.results[0].value;

        expect(screen.getByText('On')).toBeInTheDocument();
        expect(screen.queryByText(/data breach/)).not.toBeInTheDocument();
    });

    it('still shows On when the breach count fails to load', async () => {
        const api = vi.fn().mockRejectedValue(new Error('Network error'));
        setup({ api });

        await waitFor(() => expect(api).toHaveBeenCalled());
        await expect(api.mock.results[0].value).rejects.toThrow();

        expect(screen.getByText('On')).toBeInTheDocument();
        expect(screen.queryByText(/data breach/)).not.toBeInTheDocument();
    });

    it('shows neither state while user settings load', () => {
        setup({ loading: true });

        expect(screen.getByTestId('skeleton-loader')).toBeInTheDocument();
        expect(screen.queryByText('On')).not.toBeInTheDocument();
        expect(screen.queryByText('Off')).not.toBeInTheDocument();
    });
});
