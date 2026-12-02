import { c, msgid } from 'ttag';

import { useAddresses } from '@proton/account/addresses/hooks';
import { selectMemberAddressRules } from '@proton/account/members/selectors';
import { useOrganization } from '@proton/account/organization/hooks';
import { useOrganizationKey } from '@proton/account/organizationKey/hooks';
import { Button } from '@proton/atoms/Button/Button';
import Alert from '@proton/components/components/alert/Alert';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import { useSelector } from '@proton/redux-shared-store/sharedProvider';
import { BRAND_NAME, MEMBER_PRIVATE } from '@proton/shared/lib/constants';
import type { Member } from '@proton/shared/lib/interfaces/Member';
import clsx from '@proton/utils/clsx';

import { useAddAddressModal } from './useAddAddressModal';

interface Props {
    member: Member;
    isCard?: boolean;
}

const AddAddressButton = ({ member, isCard }: Props) => {
    const [organization] = useOrganization();
    const [addresses] = useAddresses();
    const [organizationKey] = useOrganizationKey();
    const { useEmail } = useSelector(selectMemberAddressRules);
    const { addAddress, modals } = useAddAddressModal([member]);

    if (member.Private === MEMBER_PRIVATE.READABLE && !organizationKey?.privateKey) {
        const activateLink = (
            <SettingsLink path="/organization-keys" key="activate">{c('Action').t`activate`}</SettingsLink>
        );
        return (
            <Alert className="mb-4" type="warning">
                {c('Warning')
                    .jt`You must ${activateLink} the organization key before adding an email address to a non-private member.`}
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
