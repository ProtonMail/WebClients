import { useAddresses } from '@proton/account/addresses/hooks';
import { useCustomDomains } from '@proton/account/domains/hooks';
import { useMemberAddressRules } from '@proton/account/members/hooks';
import { getDomainAddressError } from '@proton/account/members/validateAddUser';
import { useProtonDomains } from '@proton/account/protonDomains/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import BYOEClaimProtonAddressModal from '@proton/byoe/src/components/BYOEClaimProtonAddressModal/BYOEClaimProtonAddressModal';
import { BYOE_CLAIM_PROTON_ADDRESS_SOURCE } from '@proton/byoe/src/constants';
import { useModalTwoStatic } from '@proton/components/components/modalTwo/useModalTwo';
import AddressModal from '@proton/mail-settings/addresses/AddressModal';
import { APPS } from '@proton/shared/lib/constants';
import {
    getAvailableAddressDomains,
    getCanAddAddressToMember,
    getIsBYOEOnlyAccount,
} from '@proton/shared/lib/helpers/address';
import type { Member } from '@proton/shared/lib/interfaces/Member';

/** Adds an address to a member, or to one of `members` that the admin picks in the modal. */
export const useAddAddressModal = (members: Member[] | undefined) => {
    const [user] = useUser();
    const [addresses] = useAddresses();
    const [customDomains] = useCustomDomains();
    const [{ premiumDomains, protonDomains }] = useProtonDomains();
    const [{ useEmail }] = useMemberAddressRules();
    const { createNotification } = useNotifications();
    const [addressModal, showAddressModal] = useModalTwoStatic(AddressModal);
    const [claimModal, showClaimModal] = useModalTwoStatic(BYOEClaimProtonAddressModal);

    // In email mode members get an external email, otherwise they need a domain to add the address on
    const canGetAddress = (member: Member) =>
        getCanAddAddressToMember(member) &&
        (useEmail ||
            getAvailableAddressDomains({ member, user, premiumDomains, customDomains, protonDomains }).length > 0);
    // The modal's member picker only offers these
    const membersThatCanGetAddress = (members ?? []).filter(canGetAddress);

    const addAddress = (member?: Member) => {
        // For one member, they must be able to get one. From the Console Add address action, someone must.
        if (member ? !canGetAddress(member) : !membersThatCanGetAddress.length) {
            createNotification({ type: 'error', text: getDomainAddressError() });
            return;
        }

        if (member?.Self && !useEmail && getIsBYOEOnlyAccount(addresses)) {
            showClaimModal({ toApp: APPS.PROTONMAIL, source: BYOE_CLAIM_PROTON_ADDRESS_SOURCE.ADD_ADDRESS });
            return;
        }

        showAddressModal({ member, members: membersThatCanGetAddress, useEmail });
    };

    return {
        addAddress,
        useEmail,
        modals: (
            <>
                {addressModal}
                {claimModal}
            </>
        ),
        isOpen: !!addressModal || !!claimModal,
    };
};
