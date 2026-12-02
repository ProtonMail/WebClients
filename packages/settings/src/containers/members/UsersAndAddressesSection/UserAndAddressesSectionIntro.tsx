import { c, msgid } from 'ttag';

import { useCustomDomains } from '@proton/account/domains/hooks';
import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useMember } from '@proton/account/member/hook';
import { useMemberCapabilities } from '@proton/account/members/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { useUser } from '@proton/account/user/hooks';
import { Button } from '@proton/atoms/Button/Button';
import { useSubscriptionModal } from '@proton/payments-hooks/subscription/subscriptionModalContext';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import { MAIL_APP_NAME, MEMBER_SUBSCRIBER } from '@proton/shared/lib/constants';

interface Props {
    onOpenNewDomainModal: (open: boolean) => void;
}
const UserAndAddressesSectionIntro = ({ onOpenNewDomainModal }: Props) => {
    const [user] = useUser();
    const [member] = useMember();
    const [organization] = useOrganization();
    const [customDomains] = useCustomDomains();
    const [entitlements] = useEntitlementChecksForOrgAndUser();

    const [openSubscriptionModal, loadingSubscriptionModal] = useSubscriptionModal();

    const [{ isFamilyGroup, hasExternalMemberCapableB2BPlan, aiIncludedForEveryMember }] = useMemberCapabilities();

    if (isFamilyGroup) {
        return c('familyOffer_2023:Info for members section')
            .t`Add, remove, and make changes to user accounts in your family group.`;
    }

    if (hasExternalMemberCapableB2BPlan || entitlements.isB2B) {
        const handleGetMoreLicense = () =>
            openSubscriptionModal({
                step: SUBSCRIPTION_STEPS.CHECKOUT,
                disablePlanSelection: true,
            });

        const maxMembers = organization?.MaxMembers || 0;
        const usedMembers = organization?.UsedMembers || 0;
        const maxAI = organization?.MaxAI || 0;
        const usedAI = organization?.UsedAI || 0;

        const MoreLicenseButton = () => {
            if (user.canPay && member?.Subscriber === MEMBER_SUBSCRIBER.PAYER) {
                return (
                    <Button
                        shape="outline"
                        color="norm"
                        size="small"
                        disabled={loadingSubscriptionModal}
                        onClick={handleGetMoreLicense}
                    >
                        {c('Action').t`Get more licenses`}
                    </Button>
                );
            }

            return null;
        };

        if (organization?.RequiresDomain && customDomains?.length === 0) {
            return (
                <>
                    <p className="m-0 lg:max-w-4/5">
                        {c('Message')
                            .t`Connect your custom domain (e.g. yourcompany.com) to create email addresses for other people, manage ${MAIL_APP_NAME} for a business, school, or group.`}
                    </p>
                    <Button shape="outline" color="norm" size="small" onClick={() => onOpenNewDomainModal(true)}>
                        {c('Action').t`Add domain`}
                    </Button>
                </>
            );
        }

        // When every user license comes with the writing assistant, its usage adds nothing
        if (maxAI > 0 && !aiIncludedForEveryMember) {
            if (usedAI === 0) {
                return (
                    <>
                        <p className="m-0 lg:max-w-1/2">
                            {c('Info').ngettext(
                                msgid`You are currently using ${usedMembers} of your ${maxMembers} available user license and none of your ${maxAI} available writing assistant license.`,
                                `You are currently using ${usedMembers} of your ${maxMembers} available user license and none of your ${maxAI} available writing assistant licenses.`,
                                maxMembers
                            )}
                        </p>
                        <MoreLicenseButton />
                    </>
                );
            }

            return (
                <>
                    <p className="m-0 lg:max-w-1/2">
                        {c('Info').ngettext(
                            msgid`You are currently using ${usedMembers} of your ${maxMembers} available user license and ${usedAI} of your ${maxAI} available writing assistant license.`,
                            `You are currently using ${usedMembers} of your ${maxMembers} available user licenses and ${usedAI} of your ${maxAI} available writing assistant licenses.`,
                            maxMembers
                        )}
                    </p>
                    <MoreLicenseButton />
                </>
            );
        }

        return (
            <>
                <p className="m-0">
                    {c('Info').ngettext(
                        msgid`You are currently using ${usedMembers} of your ${maxMembers} available user license.`,
                        `You are currently using ${usedMembers} of your ${maxMembers} available user licenses.`,
                        maxMembers
                    )}
                </p>
                <MoreLicenseButton />
            </>
        );
    }

    return c('familyOffer_2023:Info for members section')
        .t`Add, remove, and make changes to user accounts in your organization.`;
};

export default UserAndAddressesSectionIntro;
