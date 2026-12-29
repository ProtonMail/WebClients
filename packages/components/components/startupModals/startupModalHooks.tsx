import { useModalState } from '@proton/atoms/Modal/useModalState';
import useFeature from '@proton/features/useFeature';
import { useCancellationReminder } from '@proton/payments-hooks/subscription/cancellationReminder/useCancellationReminder';

import NetPromoterScoreModal from '../../containers/netPromoterScore/NetPromoterScoreModal';
import { npsConfig } from '../../containers/netPromoterScore/config';
import { getFeatureCode } from '../../containers/netPromoterScore/helpers';
import { useNPSEligiblity } from '../../containers/netPromoterScore/hooks/useNPSEligibility';
import type { NPSApplication } from '../../containers/netPromoterScore/interface';
import LightLabellingFeatureModal from '../../containers/organization/logoUpload/LightLabellingFeatureModal';
import { useShowLightLabellingFeatureModal } from '../../containers/organization/logoUpload/useShowLightLabellingFeatureModal';
import CancellationReminderModal from '../../containers/payments/subscription/cancellationReminder/CancellationReminderModal';
import type { StartupModal } from './types';

export const useLightLabellingFeatureModal: () => StartupModal = () => {
    const [modal, setModal, renderModal] = useModalState();

    const showLightLabellingFeatureModal = useShowLightLabellingFeatureModal();

    return {
        showModal: showLightLabellingFeatureModal,
        activateModal: () => setModal(true),
        component: renderModal ? <LightLabellingFeatureModal {...modal} /> : null,
    };
};

export const useCancellationReminderModal: () => StartupModal = () => {
    const [modal, setModal, renderModal] = useModalState();

    const { subscriptionToRemindAbout, loading } = useCancellationReminder();

    return {
        showModal: !loading && subscriptionToRemindAbout !== undefined,
        activateModal: () => setModal(true),
        component: renderModal ? <CancellationReminderModal {...modal} /> : null,
    };
};

export const useNetPromoterScoreModal = (application: NPSApplication): StartupModal => {
    const [modal, setModal, renderModal] = useModalState();
    const showModal = useNPSEligiblity(application);
    const featureCode = getFeatureCode(application);
    const { update } = useFeature(featureCode);
    const appName = npsConfig[application];

    return {
        showModal,
        activateModal: () => setModal(true),
        component: renderModal ? (
            <NetPromoterScoreModal config={appName} updateFeatureValue={update} {...modal} />
        ) : null,
    };
};
