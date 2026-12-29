import { c } from 'ttag';

import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';
import {
    APP_UPSELL_REF_PATH,
    LUMO_SHORT_APP_NAME,
    MAIL_UPSELL_PATHS,
    UPSELL_COMPONENT,
} from '@proton/shared/lib/constants';
import { getUpsellRef } from '@proton/shared/lib/helpers/ref';
import scribeIllustration from '@proton/styles/assets/img/illustrations/upsell-composer-assistant.svg';
import lumoIllustration from '@proton/styles/assets/img/lumo/lumo-upsell-modal-header.svg';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';

import useAssistantSubscriptionStatus from '../../../hooks/assistant/useAssistantSubscriptionStatus';
import UpsellFeatureList from '../UpsellFeatureList';
import UpsellModal from '../UpsellModal/UpsellModal';

interface Props {
    modalProps: ModalStateProps;
    isOrgUser?: boolean;
}
const ComposerAssistantB2BUpsellModal = ({ modalProps, isOrgUser }: Props) => {
    const scribeToLumo = useFlag(MailFeatureFlag.ScribeToLumo);
    const { trialStatus } = useAssistantSubscriptionStatus();
    const upsellRef = getUpsellRef({
        app: APP_UPSELL_REF_PATH.MAIL_UPSELL_REF_PATH,
        component: UPSELL_COMPONENT.MODAL,
        feature: MAIL_UPSELL_PATHS.ASSISTANT_COMPOSER,
    });
    const title = (() => {
        if (!scribeToLumo) {
            return c('Title').t`Your free trial has ended`;
        }
        return trialStatus === 'trial-ended'
            ? c('Title').t`Your free trial has ended`
            : c('Title').t`Craft better emails with ${LUMO_SHORT_APP_NAME}`;
    })();

    const description = (() => {
        if (!scribeToLumo) {
            return isOrgUser
                ? c('Description').t`To continue to use the writing assistant, request access from your admin.`
                : c('Description').t`To continue to use the writing assistant, add it to your subscription.`;
        }
        const requestAccessFromAdmin = (
            <b key="request-access-from-admin">
                {
                    // translator: Full sentence is "To use the Lumo writing assistant, request access from your admin." or "To continue to use the Lumo writing assistant, request access from your admin."
                    c('Description').t`request access from your admin`
                }
            </b>
        );
        if (trialStatus === 'trial-ended') {
            return isOrgUser
                ? c('Description')
                      .jt`To continue to use the ${LUMO_SHORT_APP_NAME} writing assistant, ${requestAccessFromAdmin}.`
                : c('Description')
                      .t`To continue to use the ${LUMO_SHORT_APP_NAME} writing assistant, add it to your subscription.`;
        }
        return isOrgUser
            ? c('Description').jt`To use the ${LUMO_SHORT_APP_NAME} writing assistant, ${requestAccessFromAdmin}.`
            : c('Description').t`To use the ${LUMO_SHORT_APP_NAME} writing assistant, add it to your subscription.`;
    })();

    return (
        <UpsellModal
            title={title}
            description={
                <>
                    {description}
                    <div className="mt-6 text-left">
                        <UpsellFeatureList
                            hideInfo
                            features={[
                                'generate-emails-with-prompt',
                                'quickly-craft-replies',
                                'proofread-an-refine',
                                'save-time-emailing',
                            ]}
                        />
                    </div>
                </>
            }
            illustration={scribeToLumo ? lumoIllustration : scribeIllustration}
            modalProps={modalProps}
            upsellRef={upsellRef}
            hideUpgradeButton={isOrgUser && scribeToLumo}
        />
    );
};

export default ComposerAssistantB2BUpsellModal;
