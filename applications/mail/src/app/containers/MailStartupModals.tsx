import { useState } from 'react';

import { useUser } from '@proton/account/user/hooks';
import { useWelcomeFlags } from '@proton/account/welcomeFlags';
import EasySwitchProvider from '@proton/activation/src/logic/StoreProvider';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import StartupModals from '@proton/components/components/startupModals/StartupModals';
import {
    useCancellationReminderModal,
    useLightLabellingFeatureModal,
    useNetPromoterScoreModal,
} from '@proton/components/components/startupModals/startupModalHooks';
import type { StartupModal } from '@proton/components/components/startupModals/types';
import { InboxDesktopFreeTrialOnboardingModal } from '@proton/components/containers/desktop/freeTrial/InboxDesktopFreeTrialOnboardingModal';
import useInboxFreeTrial from '@proton/components/containers/desktop/freeTrial/useInboxFreeTrial';
import { NPSApplication } from '@proton/components/containers/netPromoterScore/interface';
import { useOfferStartupModal } from '@proton/offers-delivery/components/useOfferStartupModal';
import { useTrialEndedModal } from '@proton/payments-ui/containers/subscription/useTrialEndedModal';
import { isElectronMail } from '@proton/shared/lib/helpers/desktop';

import MailOnboardingModal from '../components/onboarding/modal/MailOnboardingModal';
import { PostSignupSurvey } from '../components/postSignupSurvey/PostSignupSurvey';
import { usePostSignupSurveyEligibility } from '../components/postSignupSurvey/hooks/usePostSignupSurveyEligibility';

const useMailOnboardingModal: () => StartupModal = () => {
    const [modal, setModal, renderModal] = useModalState();

    const { welcomeFlags, setDone: setWelcomeFlagsDone } = useWelcomeFlags();
    const onboardingOpen = !welcomeFlags.isDone || welcomeFlags.isReplay;
    const isSurveyEligible = usePostSignupSurveyEligibility();
    const [surveyOpen, setSurveyOpen] = useState(false);

    return {
        showModal: onboardingOpen && !isElectronMail,
        activateModal: () => setModal(true),
        component: (
            <>
                {renderModal ? (
                    <EasySwitchProvider>
                        <MailOnboardingModal
                            onDone={(result) => {
                                // Users of the first treatment finish with the survey, they are welcomed once it is closed.
                                // The onboarding tells if the user is in the audience, the same as for the other treatments
                                if (isSurveyEligible && result?.isSurveyAudience) {
                                    setSurveyOpen(true);
                                } else {
                                    setWelcomeFlagsDone();
                                }
                                modal.onClose();
                            }}
                            onExit={modal.onExit}
                            open={modal.open}
                            onClose={modal.onClose}
                            hideDiscoverApps
                        />
                    </EasySwitchProvider>
                ) : null}
                {surveyOpen ? (
                    <PostSignupSurvey
                        onClose={() => {
                            setSurveyOpen(false);
                            setWelcomeFlagsDone();
                        }}
                    />
                ) : null}
            </>
        ),
    };
};

const useInboxDesktopFreeTrialOnboardingModal: () => StartupModal = () => {
    const [modal, setModal, renderModal] = useModalState();
    const { firstLogin } = useInboxFreeTrial();
    const [user] = useUser();

    return {
        showModal: !!(firstLogin && isElectronMail && !user.hasPaidMail),
        activateModal: () => setModal(true),
        component: renderModal ? <InboxDesktopFreeTrialOnboardingModal {...modal} /> : null,
    };
};

const useStartupModals: () => StartupModal[] = () => {
    const trialEndedModal = useTrialEndedModal();
    const reminderModal = useCancellationReminderModal();
    const onboardingModal = useMailOnboardingModal();
    const inboxDesktopFreeTrialOnboardingModal = useInboxDesktopFreeTrialOnboardingModal();
    const lightLabellingFeatureModal = useLightLabellingFeatureModal();
    const netPromoterScoreModal = useNetPromoterScoreModal(
        isElectronMail ? NPSApplication.DesktopMail : NPSApplication.WebMail
    );
    const offerModal = useOfferStartupModal();

    return [
        trialEndedModal,
        reminderModal,
        inboxDesktopFreeTrialOnboardingModal,
        onboardingModal,
        lightLabellingFeatureModal,
        netPromoterScoreModal,
        offerModal,
    ];
};

const MailStartupModals = () => {
    const modals = useStartupModals();
    return <StartupModals modals={modals} />;
};

export default MailStartupModals;
