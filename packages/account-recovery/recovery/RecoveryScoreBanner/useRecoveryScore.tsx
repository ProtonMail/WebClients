import { useRecoveryState } from '@proton/account/safetyReview/recoveryState/useRecoveryState';
import { useConfig } from '@proton/app-context/useConfig';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import { APPS } from '@proton/shared/lib/constants';

import RecoveryScoreModal from './RecoveryScoreModal';
import { getRecoveryScoreCta, getRecoveryScoreState } from './recoveryScoreState';

/** The recoverability score, shared by the full banner and the compact row */
export const useRecoveryScore = () => {
    const { APP_NAME } = useConfig();
    const {
        loading,
        recoveryScore: { score, maxScore },
    } = useRecoveryState();
    const { label: scoreLabel, tone: scoreTone } = getRecoveryScoreState(score);
    const [modalProps, setModalOpen, renderModal] = useModalState();
    const isMaximumScore = score >= maxScore;
    // The lite app has no safety review to link to, and a maximum score has nothing left to improve
    const showCta = !isMaximumScore && APP_NAME !== APPS.PROTONACCOUNTLITE;

    return {
        loading,
        score,
        maxScore,
        scoreLabel,
        scoreTone,
        isMaximumScore,
        showCta,
        cta: getRecoveryScoreCta(score),
        openDetails: () => setModalOpen(true),
        detailsModal: renderModal ? <RecoveryScoreModal {...modalProps} /> : null,
    };
};
