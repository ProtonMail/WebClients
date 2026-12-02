import { fireEvent, render, screen } from '@testing-library/react';
import type { MockedFunction } from 'vitest';

import { useAddresses } from '@proton/account/addresses/hooks';
import { useCustomDomains } from '@proton/account/domains/hooks';
import { useMemberAddressRules } from '@proton/account/members/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { useOrganizationKeyInfo } from '@proton/account/organizationKey/hooks';
import { useProtonDomains } from '@proton/account/protonDomains/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import { MEMBER_PRIVATE, MEMBER_TYPE } from '@proton/shared/lib/constants';
import type { Member } from '@proton/shared/lib/interfaces/Member';
import { OrganizationKeyState } from '@proton/shared/lib/organization/helper';

import AddAddressButton from './AddAddressButton';
import { useAddAddressModal } from './useAddAddressModal';

vi.mock('@proton/account/addresses/hooks');
vi.mock('@proton/account/domains/hooks');
vi.mock('@proton/account/members/hooks');
vi.mock('@proton/account/organization/hooks');
vi.mock('@proton/account/organizationKey/hooks');
vi.mock('@proton/account/protonDomains/hooks');
vi.mock('@proton/account/user/hooks');
vi.mock('@proton/app-context/useNotifications');
vi.mock('@proton/components/components/link/SettingsLink', () => ({ default: 'a' }));
vi.mock('@proton/byoe/src/components/BYOEClaimProtonAddressModal/BYOEClaimProtonAddressModal', () => ({
    default: () => null,
}));
vi.mock('@proton/mail-settings/addresses/AddressModal', () => ({
    default: ({ useEmail, members }: { useEmail?: boolean; members: Member[] }) => (
        <>
            <div>{`address modal, use email: ${useEmail}`}</div>
            <div>{`members: ${members.map(({ ID }) => ID).join(',')}`}</div>
        </>
    ),
}));

describe('AddAddressButton', () => {
    // A managed member of an organization without a verified custom domain has no domain to add an address on
    const member = { ID: 'm', Type: MEMBER_TYPE.MANAGED, Private: MEMBER_PRIVATE.UNREADABLE } as Member;
    const createNotification = vi.fn();

    const mockOrganizationKey = ({
        organizationKeyState = OrganizationKeyState.Active,
        organizationKeyError,
        loading = false,
    }: {
        organizationKeyState?: OrganizationKeyState;
        organizationKeyError?: string;
        loading?: boolean;
    }) =>
        (useOrganizationKeyInfo as MockedFunction<any>).mockReturnValue({
            organizationKeyInfo: { state: organizationKeyState },
            organizationKeyError,
            loading,
        });
    const mockUseEmail = (useEmail: boolean) =>
        (useMemberAddressRules as MockedFunction<any>).mockReturnValue([{ useEmail }, false]);

    beforeEach(() => {
        createNotification.mockReset();
        (useUser as MockedFunction<any>).mockReturnValue([{}]);
        (useOrganization as MockedFunction<any>).mockReturnValue([{ MaxAddresses: 3 }]);
        (useAddresses as MockedFunction<any>).mockReturnValue([[]]);
        (useCustomDomains as MockedFunction<any>).mockReturnValue([[]]);
        (useProtonDomains as MockedFunction<any>).mockReturnValue([{ premiumDomains: [], protonDomains: [] }]);
        (useNotifications as MockedFunction<any>).mockReturnValue({ createNotification });
        mockOrganizationKey({});
        mockUseEmail(false);
    });

    it('opens the email flow without a domain', () => {
        mockUseEmail(true);
        render(<AddAddressButton member={member} />);
        fireEvent.click(screen.getByText('Add address'));

        expect(createNotification).not.toHaveBeenCalled();
        expect(screen.getByText('address modal, use email: true')).toBeTruthy();
        expect(screen.queryByText(/email addresses available/)).toBeNull();
    });

    it('needs a domain to add an address on one', () => {
        mockUseEmail(false);
        render(<AddAddressButton member={member} />);
        fireEvent.click(screen.getByText('Add Proton address'));

        expect(createNotification).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
        expect(screen.queryByText(/address modal/)).toBeNull();
        expect(screen.getByText('3 of 3 email addresses available')).toBeTruthy();
    });

    describe('an SSO member', () => {
        const ssoMember = { ...member, ID: 'sso', SSO: 1 } as Member;

        it('gets no add address button', () => {
            const { container } = render(<AddAddressButton member={ssoMember} />);

            expect(container.textContent).toBe('');
        });

        it('is not offered in the users table header', () => {
            mockUseEmail(true);
            const Header = () => {
                const { addAddress, modals } = useAddAddressModal([ssoMember, member]);
                return (
                    <>
                        <button onClick={() => addAddress()}>header</button>
                        {modals}
                    </>
                );
            };
            render(<Header />);
            fireEvent.click(screen.getByText('header'));

            expect(screen.getByText('members: m')).toBeTruthy();
        });
    });

    describe('a non-private member while the organization key cannot be used', () => {
        const nonPrivateMember = { ...member, Private: MEMBER_PRIVATE.READABLE };

        it('asks to activate the organization key', () => {
            mockOrganizationKey({
                organizationKeyState: OrganizationKeyState.Activate,
                organizationKeyError: 'The organization key must be activated first.',
            });
            render(<AddAddressButton member={nonPrivateMember} />);

            expect(screen.getByText(/the organization key before adding an email address/)).toBeTruthy();
            expect(screen.queryByRole('button')).toBeNull();
        });

        it('explains why the key cannot be used otherwise', () => {
            mockOrganizationKey({
                organizationKeyState: OrganizationKeyState.Inactive,
                organizationKeyError: 'Permission denied, administrator privileges have been restricted.',
            });
            render(<AddAddressButton member={nonPrivateMember} />);

            expect(screen.getByText('Permission denied, administrator privileges have been restricted.')).toBeTruthy();
            expect(screen.queryByRole('button')).toBeNull();
        });

        it('shows nothing until it is known whether the key can be used', () => {
            mockOrganizationKey({ loading: true });
            const { container } = render(<AddAddressButton member={nonPrivateMember} />);

            expect(container.textContent).toBe('');
        });

        it('adds addresses once the key can be used', () => {
            render(<AddAddressButton member={nonPrivateMember} />);

            expect(screen.getByRole('button', { name: 'Add Proton address' })).toBeTruthy();
        });
    });
});
