import { MemoryRouter } from 'react-router-dom';

import { render, screen } from '@testing-library/react';

import { useAddresses } from '@proton/account/addresses/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { ADDRESS_STATUS, ADDRESS_TYPE } from '@proton/shared/lib/constants';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import {
    LOGIN_IDENTIFIER_POLICY,
    RESTRICTED_LOGIN_IDENTIFIER_POLICY,
    type UserSettings,
} from '@proton/shared/lib/interfaces/UserSettings';
import { buildUser } from '@proton/shared/testing/buildUser';

import SignInRestrictionNavItem from './SignInRestrictionNavItem';

vi.mock('@proton/account/addresses/hooks');
vi.mock('@proton/account/user/hooks');
vi.mock('@proton/account/userSettings/hooks');

const mockUseAddresses = vi.mocked(useAddresses);
const mockUseUser = vi.mocked(useUser);
const mockUseUserSettings = vi.mocked(useUserSettings);

const primaryAddress = {
    Email: 'eric.norbert@example.com',
    Type: ADDRESS_TYPE.TYPE_ORIGINAL,
    Status: ADDRESS_STATUS.STATUS_ENABLED,
} as Address;

interface SetupOptions {
    policy?: number;
    username?: string;
    loading?: boolean;
}

const setup = ({ policy = LOGIN_IDENTIFIER_POLICY.ALL, username = 'eric', loading = false }: SetupOptions = {}) => {
    mockUseUser.mockReturnValue([buildUser({ Name: username }), false]);
    mockUseAddresses.mockReturnValue([[primaryAddress], false] as ReturnType<typeof useAddresses>);
    mockUseUserSettings.mockReturnValue([{ LoginIdentifierPolicy: policy } as UserSettings, loading, undefined]);

    render(
        <MemoryRouter>
            <SignInRestrictionNavItem to="/security/sign-in-restriction" title="Restrict sign-in" />
        </MemoryRouter>
    );
};

describe('SignInRestrictionNavItem', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('is off when every identifier can be used to sign in', () => {
        setup({ policy: LOGIN_IDENTIFIER_POLICY.ALL });

        expect(screen.getByText('Off')).toBeInTheDocument();
        expect(screen.queryByText('eric')).not.toBeInTheDocument();
    });

    it('treats an empty policy as unrestricted, as the API does', () => {
        setup({ policy: 0 });

        expect(screen.getByText('Off')).toBeInTheDocument();
    });

    it('shows the username that still works when sign-in is restricted', () => {
        setup({ policy: RESTRICTED_LOGIN_IDENTIFIER_POLICY, username: 'eric' });

        expect(screen.getByText('On')).toBeInTheDocument();
        expect(screen.getByText('eric')).toBeInTheDocument();
    });

    it('shows the primary email when the account has no username', () => {
        setup({ policy: RESTRICTED_LOGIN_IDENTIFIER_POLICY, username: '' });

        expect(screen.getByText('On')).toBeInTheDocument();
        expect(screen.getByText('eric.norbert@example.com')).toBeInTheDocument();
    });

    it('shows neither state while user settings load', () => {
        setup({ policy: RESTRICTED_LOGIN_IDENTIFIER_POLICY, loading: true });

        expect(screen.getByTestId('skeleton-loader')).toBeInTheDocument();
        expect(screen.queryByText('On')).not.toBeInTheDocument();
        expect(screen.queryByText('Off')).not.toBeInTheDocument();
    });
});
