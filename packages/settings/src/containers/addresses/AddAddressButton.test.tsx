import { fireEvent, render, screen } from '@testing-library/react';
import type { MockedFunction } from 'vitest';

import { useAddresses } from '@proton/account/addresses/hooks';
import { useCustomDomains } from '@proton/account/domains/hooks';
import { useMemberAddressRules } from '@proton/account/members/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { useOrganizationKey } from '@proton/account/organizationKey/hooks';
import { useProtonDomains } from '@proton/account/protonDomains/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import { MEMBER_PRIVATE, MEMBER_TYPE } from '@proton/shared/lib/constants';
import type { Member } from '@proton/shared/lib/interfaces/Member';

import AddAddressButton from './AddAddressButton';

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
    default: ({ useEmail }: { useEmail?: boolean }) => <div>{`address modal, use email: ${useEmail}`}</div>,
}));

describe('AddAddressButton', () => {
    // A managed member of an organization without a verified custom domain has no domain to add an address on
    const member = { ID: 'm', Type: MEMBER_TYPE.MANAGED, Private: MEMBER_PRIVATE.UNREADABLE } as Member;
    const createNotification = vi.fn();

    beforeEach(() => {
        createNotification.mockReset();
        (useUser as MockedFunction<any>).mockReturnValue([{}]);
        (useOrganization as MockedFunction<any>).mockReturnValue([{ MaxAddresses: 3 }]);
        (useAddresses as MockedFunction<any>).mockReturnValue([[]]);
        (useCustomDomains as MockedFunction<any>).mockReturnValue([[]]);
        (useProtonDomains as MockedFunction<any>).mockReturnValue([{ premiumDomains: [], protonDomains: [] }]);
        (useOrganizationKey as MockedFunction<any>).mockReturnValue([undefined]);
        (useNotifications as MockedFunction<any>).mockReturnValue({ createNotification });
    });

    const mockUseEmail = (useEmail: boolean) =>
        (useMemberAddressRules as MockedFunction<any>).mockReturnValue([{ useEmail }, false]);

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
});
