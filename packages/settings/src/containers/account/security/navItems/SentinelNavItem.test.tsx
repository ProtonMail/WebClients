import { MemoryRouter } from 'react-router-dom';

import { render, screen } from '@testing-library/react';

import { useSelector } from '@proton/redux-shared-store/sharedProvider';

import SentinelNavItem from './SentinelNavItem';

vi.mock('@proton/redux-shared-store/sharedProvider');

const mockUseSelector = vi.mocked(useSelector);

interface SetupOptions {
    checked?: boolean;
    eligible?: boolean;
    loading?: boolean;
}

const setup = ({ checked = false, eligible = true, loading = false }: SetupOptions = {}) => {
    // Only the fields of selectUserSentinel the row reads
    mockUseSelector.mockReturnValue({ checked, eligible, loading });

    render(
        <MemoryRouter>
            <SentinelNavItem to="/security/sentinel" title="Proton Sentinel" />
        </MemoryRouter>
    );
};

describe('SentinelNavItem', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('is on when Sentinel is on', () => {
        setup({ checked: true });

        expect(screen.getByText('On')).toBeInTheDocument();
    });

    it('is on when an organization enforces Sentinel for a member whose plan does not include it', () => {
        setup({ checked: true, eligible: false });

        expect(screen.getByText('On')).toBeInTheDocument();
        expect(screen.queryByText('Activate')).not.toBeInTheDocument();
    });

    it('is off, without a warning, when an eligible user has Sentinel off', () => {
        setup({ checked: false, eligible: true });

        expect(screen.getByText('Off')).toBeInTheDocument();
        expect(screen.queryByText('Activate')).not.toBeInTheDocument();
        expect(screen.queryByText('Enable')).not.toBeInTheDocument();
    });

    it('invites users whose plan does not include Sentinel to activate it', () => {
        setup({ checked: false, eligible: false });

        expect(screen.getByText('Activate')).toBeInTheDocument();
        expect(screen.queryByText('Off')).not.toBeInTheDocument();
        // The row still opens the subpage, which offers the upgrade
        expect(screen.getByRole('link')).toHaveAttribute('href', '/security/sentinel');
    });

    it('shows no state while Sentinel settings load', () => {
        setup({ checked: false, eligible: false, loading: true });

        expect(screen.getByTestId('skeleton-loader')).toBeInTheDocument();
        expect(screen.queryByText('On')).not.toBeInTheDocument();
        expect(screen.queryByText('Off')).not.toBeInTheDocument();
        expect(screen.queryByText('Activate')).not.toBeInTheDocument();
    });
});
