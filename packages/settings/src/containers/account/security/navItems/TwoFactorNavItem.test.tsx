import { MemoryRouter } from 'react-router-dom';

import { render, screen } from '@testing-library/react';

import { useUserSettings } from '@proton/account/userSettings/hooks';
import { SETTINGS_2FA_ENABLED, type UserSettings } from '@proton/shared/lib/interfaces/UserSettings';

import TwoFactorNavItem from './TwoFactorNavItem';

vi.mock('@proton/account/userSettings/hooks');

const mockUseUserSettings = vi.mocked(useUserSettings);

const setup = ({ enabled = 0, loading = false }: { enabled?: number; loading?: boolean } = {}) => {
    const userSettings = { '2FA': { Enabled: enabled } } as UserSettings;
    mockUseUserSettings.mockReturnValue([userSettings, loading, undefined]);

    render(
        <MemoryRouter>
            <TwoFactorNavItem to="/security/two-fa" title="Two-factor authentication" />
        </MemoryRouter>
    );
};

describe('TwoFactorNavItem', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('links to the two-factor authentication subpage', () => {
        setup();

        expect(screen.getByRole('link')).toHaveAttribute('href', '/security/two-fa');
        expect(screen.getByText('Two-factor authentication')).toBeInTheDocument();
    });

    it('asks to enable two-factor authentication when it is off', () => {
        setup({ enabled: 0 });

        expect(screen.getByText('Enable')).toBeInTheDocument();
        expect(screen.queryByText('On')).not.toBeInTheDocument();
    });

    it.each([
        ['an authenticator app', SETTINGS_2FA_ENABLED.OTP],
        ['a security key', SETTINGS_2FA_ENABLED.FIDO2],
        ['both methods', SETTINGS_2FA_ENABLED.OTP | SETTINGS_2FA_ENABLED.FIDO2],
    ])('is on with %s', (_method, enabled) => {
        setup({ enabled });

        expect(screen.getByText('On')).toBeInTheDocument();
        expect(screen.queryByText('Enable')).not.toBeInTheDocument();
    });

    it('shows neither state while user settings load', () => {
        setup({ loading: true });

        expect(screen.getByTestId('skeleton-loader')).toBeInTheDocument();
        expect(screen.queryByText('On')).not.toBeInTheDocument();
        expect(screen.queryByText('Enable')).not.toBeInTheDocument();
    });
});
