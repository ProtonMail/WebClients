import { c, msgid } from 'ttag';

import { useAddresses } from '@proton/account/addresses/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { useOrganizationKeyInfo } from '@proton/account/organizationKey/hooks';
import { Button } from '@proton/atoms/Button/Button';
import Alert from '@proton/components/components/alert/Alert';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import { getCanAddAddressToMember } from '@proton/shared/lib/helpers/address';
import type { Member } from '@proton/shared/lib/interfaces/Member';
import { getCanGenerateMemberKeys } from '@proton/shared/lib/keys/memberKeys';
import { OrganizationKeyState } from '@proton/shared/lib/organization/helper';
import clsx from '@proton/utils/clsx';

import { useAddAddressModal } from './useAddAddressModal';

interface Props {
    member: Member;
    isCard?: boolean;
}

const AddAddressButton = ({ member, isCard }: Props) => {
    const [organization] = useOrganization();
    const [addresses] = useAddresses();
    const { organizationKeyInfo, organizationKeyError, loading: loadingOrganizationKey } = useOrganizationKeyInfo();
    const { addAddress, modals, useEmail } = useAddAddressModal([member]);

    if (!getCanAddAddressToMember(member)) {
        return null;
    }
    // Adding an address generates the member's keys with the organization key
    const needsOrganizationKey = getCanGenerateMemberKeys(member);
    if (needsOrganizationKey && loadingOrganizationKey) {
        // Until it is known whether the key can be used, so that the button doesn't turn into the warning
        return null;
    }
    if (needsOrganizationKey && organizationKeyError) {
        const activateLink = (
            <SettingsLink path="/organization-keys" key="activate">{c('Action').t`activate`}</SettingsLink>
        );
        return (
            <Alert className="mb-4" type="warning">
                {organizationKeyInfo.state === OrganizationKeyState.Activate
                    ? c('Warning')
                          .jt`You must ${activateLink} the organization key before adding an email address to a non-private member.`
                    : organizationKeyError}
            </Alert>
        );
    }

    const maxAddresses = organization?.MaxAddresses ?? 0;
    const usedAddresses = addresses?.length ? (organization?.UsedAddresses ?? 1) : 0;
    // This value may become negative due to the API may allow plan changes for disabled addresses
    const addressesAvailable = Math.max(maxAddresses - usedAddresses, 0);

    return (
        <div>
            <Button
                shape="outline"
                onClick={() => addAddress(member)}
                data-testid="settings:identity-section:add-address"
            >
                {useEmail ? c('Action').t`Add address` : c('Action').t`Add ${BRAND_NAME} address`}
            </Button>
            {/* External addresses have their own limit per user, not the organization's */}
            {maxAddresses > 0 && !useEmail && (
                <p className={clsx('color-weak text-sm', isCard ? 'mt-1 mb-0' : 'my-2')}>
                    {c('Label').ngettext(
                        msgid`${addressesAvailable} of ${maxAddresses} email address available`,
                        `${addressesAvailable} of ${maxAddresses} email addresses available`,
                        addressesAvailable
                    )}
                </p>
            )}
            {modals}
        </div>
    );
};

export default AddAddressButton;
