import { c } from 'ttag';

import { useOrganization } from '@proton/account/organization/hooks';
import { Banner } from '@proton/atoms/Banner/Banner';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import { APPS } from '@proton/shared/lib/constants';

interface Props {
    onClose?: () => void;
}

const AddressesSection = ({ onClose }: Props) => {
    const [organization] = useOrganization();

    if (!organization?.HasKeys) {
        return (
            <div className="mb-4">
                <ButtonLike
                    as={SettingsLink}
                    onClick={() => onClose?.()}
                    path="/identity-addresses#addresses"
                    app={APPS.PROTONMAIL}
                >{c('Action').t`Add address`}</ButtonLike>
            </div>
        );
    }

    if (organization?.MaxMembers > 1) {
        return (
            <>
                <Banner variant="info" className="mb-4">{c('Info for domain modal')
                    .t`Add a new user to your organization and create an address for it.`}</Banner>
                <div className="mb-4">
                    <ButtonLike as={SettingsLink} color="norm" onClick={() => onClose?.()} path="/users-addresses">{c(
                        'Action'
                    ).t`Add user`}</ButtonLike>
                </div>
                <Banner variant="info" className="mb-4">{c('Info for domain modal')
                    .t`Add a new address for the existing users of your organization.`}</Banner>
                <div className="mb-4">
                    <ButtonLike as={SettingsLink} color="norm" onClick={() => onClose?.()} path="/users-addresses">{c(
                        'Action'
                    ).t`Add address`}</ButtonLike>
                </div>
            </>
        );
    }

    return (
        <div className="mb-4">
            <ButtonLike as={SettingsLink} onClick={() => onClose?.()} path="/users-addresses">{c('Action')
                .t`Add address`}</ButtonLike>
        </div>
    );
};

export default AddressesSection;
