import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useMember } from '@proton/account/member/hook';
import { useOrganization } from '@proton/account/organization/hooks';
import { Loader } from '@proton/atoms/Loader/Loader';
import { isOrganization, isSuperAdmin } from '@proton/shared/lib/organization/helper';

import type { ModalStateProps } from '../../modalTwo/useModalState';
import ComposerAssistantB2BUpsellModal from './ComposerAssistantB2BUpsellModal';
import ComposerAssistantB2CUpsellModal from './ComposerAssistantB2CUpsellModal';
import { getIsB2CUserAbleToRunScribe } from './ComposerAssistantUpsellModal.helpers';

interface Props {
    modalProps: ModalStateProps;
}

const ComposerAssistantUpsellModal = ({ modalProps }: Props) => {
    const [subscriptions = [], loadingSubscriptions] = useAllSubscriptions();
    const [organization, loadingOrg] = useOrganization();
    const [member, loadingMember] = useMember();
    const isOrgUser = isOrganization(organization) && !isSuperAdmin(member ? [member] : []);

    // Depending on the user plan, show a different upsell modal
    // B2B users will be asked to buy Scribe addon and B2C users will be asked to upgrade to proton Duo
    const isB2CUser = getIsB2CUserAbleToRunScribe(subscriptions, organization, member);

    if (loadingOrg || loadingMember || loadingSubscriptions) {
        return <Loader />;
    }

    return (
        <>
            {isB2CUser ? (
                <ComposerAssistantB2CUpsellModal modalProps={modalProps} />
            ) : (
                <ComposerAssistantB2BUpsellModal modalProps={modalProps} isOrgUser={isOrgUser} />
            )}
        </>
    );
};

export default ComposerAssistantUpsellModal;
