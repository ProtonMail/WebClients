import { useAddresses } from '@proton/account/addresses/hooks';
import { useCustomDomains } from '@proton/account/domains/hooks';
import { selectMemberAddressRules } from '@proton/account/members/selectors';
import { getDomainAddressError } from '@proton/account/members/validateAddUser';
import { useOrganization } from '@proton/account/organization/hooks';
import { useGetOrganizationKey } from '@proton/account/organizationKey/hooks';
import { useProtonDomains } from '@proton/account/protonDomains/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import BYOEClaimProtonAddressModal from '@proton/byoe/src/components/BYOEClaimProtonAddressModal/BYOEClaimProtonAddressModal';
import { BYOE_CLAIM_PROTON_ADDRESS_SOURCE } from '@proton/byoe/src/constants';
import { useModalTwoStatic } from '@proton/components/components/modalTwo/useModalTwo';
import AddressModal from '@proton/mail-settings/addresses/AddressModal';
import { useSelector } from '@proton/redux-shared-store/sharedProvider';
import { APPS, MEMBER_PRIVATE } from '@proton/shared/lib/constants';
import { getAvailableAddressDomains, getIsBYOEOnlyAccount } from '@proton/shared/lib/helpers/address';
import type { Member } from '@proton/shared/lib/interfaces/Member';
import { getOrganizationKeyInfo, validateOrganizationKey } from '@proton/shared/lib/organization/helper';

/** Adds an address to a member, or to one of `members` that the admin picks in the modal. */
export const useAddAddressModal = (members: Member[] | undefined) => {
    const [user] = useUser();
    const [organization] = useOrganization();
    const [addresses] = useAddresses();
    const [customDomains] = useCustomDomains();
    const [{ premiumDomains, protonDomains }] = useProtonDomains();
    const getOrganizationKey = useGetOrganizationKey();
    const { useEmail } = useSelector(selectMemberAddressRules);
    const { createNotification } = useNotifications();
    const [addressModal, showAddressModal] = useModalTwoStatic(AddressModal);
    const [claimModal, showClaimModal] = useModalTwoStatic(BYOEClaimProtonAddressModal);

    const getDomains = (member: Member) =>
        getAvailableAddressDomains({ member, user, premiumDomains, customDomains, protonDomains });
    // Members for which addresses can be created
    const addressMembers = useEmail ? members : members?.filter((member) => getDomains(member).length);

    const addAddress = async (member?: Member) => {
        if (member?.Private === MEMBER_PRIVATE.READABLE) {
            const organizationKey = await getOrganizationKey();
            const orgKeyError = validateOrganizationKey(
                getOrganizationKeyInfo(organization, organizationKey, addresses)
            );
            if (orgKeyError) {
                createNotification({ type: 'error', text: orgKeyError });
                return;
            }
        }

        if (member && !useEmail) {
            if (!getDomains(member).length) {
                createNotification({ type: 'error', text: getDomainAddressError() });
                return;
            }
            if (member.Self && getIsBYOEOnlyAccount(addresses)) {
                showClaimModal({ toApp: APPS.PROTONMAIL, source: BYOE_CLAIM_PROTON_ADDRESS_SOURCE.ADD_ADDRESS });
                return;
            }
        }

        // There needs to be available members for the add address modal to be able to open properly. We assume it's failing because of an incorrect domain
        // and not members not being fetched etc.
        if (!addressMembers?.length) {
            createNotification({ type: 'error', text: getDomainAddressError() });
            return;
        }

        showAddressModal({ member, members: addressMembers, useEmail });
    };

    return {
        addAddress,
        modals: (
            <>
                {addressModal}
                {claimModal}
            </>
        ),
        isOpen: !!addressModal || !!claimModal,
    };
};
