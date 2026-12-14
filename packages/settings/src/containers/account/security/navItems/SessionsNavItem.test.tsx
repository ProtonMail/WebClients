import { MemoryRouter } from 'react-router-dom';

import { render, screen, waitFor } from '@testing-library/react';
import type { Mock } from 'vitest';

import { useApi } from '@proton/app-context/useApi';
import { querySessions } from '@proton/shared/lib/api/auth';

import SessionsNavItem from './SessionsNavItem';

vi.mock('@proton/app-context/useApi');

const mockUseApi = vi.mocked(useApi);

const setup = (api: Mock) => {
    mockUseApi.mockReturnValue(api);

    render(
        <MemoryRouter>
            <SessionsNavItem to="/security/sessions" title="Session management" />
        </MemoryRouter>
    );
};

const withSessions = (count: number) =>
    vi.fn().mockResolvedValue({ Sessions: Array.from({ length: count }, () => ({})) });

describe('SessionsNavItem', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('requests the sessions once, without error notifications', async () => {
        const api = withSessions(2);
        setup(api);

        await screen.findByText('2 active sessions');
        expect(api).toHaveBeenCalledTimes(1);
        expect(api).toHaveBeenCalledWith(expect.objectContaining({ ...querySessions(), silence: true }));
    });

    it('shows a placeholder until the sessions arrive', async () => {
        setup(withSessions(2));

        expect(screen.getByTestId('skeleton-loader')).toBeInTheDocument();
        expect(await screen.findByText('2 active sessions')).toBeInTheDocument();
        expect(screen.queryByTestId('skeleton-loader')).not.toBeInTheDocument();
    });

    // Sessions, not devices: a phone signed in to two apps counts twice. The current session is always listed
    it.each([
        [1, '1 active session'],
        [5, '5 active sessions'],
    ])('shows %i sessions as "%s"', async (count, text) => {
        setup(withSessions(count));

        expect(await screen.findByText(text)).toBeInTheDocument();
    });

    it('shows no count, and no placeholder, when the request fails', async () => {
        setup(vi.fn().mockRejectedValue(new Error('Network error')));

        await waitFor(() => expect(screen.queryByTestId('skeleton-loader')).not.toBeInTheDocument());
        // The row title also says "active sessions", so match only the count
        expect(screen.queryByText(/^\d+ active sessions?$/)).not.toBeInTheDocument();
        // The row itself stays usable
        expect(screen.getByRole('link')).toHaveAttribute('href', '/security/sessions');
    });
});
