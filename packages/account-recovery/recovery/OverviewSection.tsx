import { useEffect, useState } from 'react';

import { dispatchGetAllAddressesKeys } from '@proton/account/addressKeys';
import { useInactiveKeys } from '@proton/account/inactiveKeys/hooks';
import { useHasSentinelRecoveryRules } from '@proton/account/recovery/sentinelHooks';
import { userKeysThunk } from '@proton/account/userKeys';
import { userSettingsThunk } from '@proton/account/userSettings';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import { SettingsLayoutVariant } from '@proton/components/containers/layout/interface';
import useSearchParamsEffect from '@proton/components/hooks/useSearchParamsEffect';
import { FeatureCode } from '@proton/features/interface';
import useFeature from '@proton/features/useFeature';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';

import RecoverDataBanner from './RecoverDataBanner';
import RecoverDataConfirmModal from './RecoverDataConfirmModal';
import RecoveryScoreBanner from './RecoveryScoreBanner/RecoveryScoreBanner';
import RecoveryScoreRow from './RecoveryScoreBanner/RecoveryScoreRow';
import SentinelBanner from './SentinelBanner/SentinelBanner';
import ReactivateKeysModal from './reactivateKeys/ReactivateKeysModal';

interface Props {
    variant?: SettingsLayoutVariant;
}
export const OverviewSection = ({ variant = SettingsLayoutVariant.Card }: Props) => {
    const dispatch = useDispatch();
    const keyReactivationRequests = useInactiveKeys();

    const [reactivateKeyProps, setReactivateKeyModalOpen, renderReactivateKeys] = useModalState();
    const [confirmProps, setDismissConfirmModalOpen, renderConfirm] = useModalState();

    const { feature: hasDismissedRecoverDataCard, get: getDismissedRecoverDataCard } = useFeature(
        FeatureCode.DismissedRecoverDataCard
    );
    // Wait until everything that picks the banners is known, so they appear once and don't swap afterwards.
    // The inactive keys are only complete once every key has been decrypted, since the key thunks fill them in.
    const [ready, setReady] = useState(false);
    useEffect(() => {
        // allSettled: a failure still shows the page, e.g. a failed flag fetch falls back to the full score banner
        void Promise.allSettled([
            dispatch(userKeysThunk()),
            dispatchGetAllAddressesKeys(dispatch),
            dispatch(userSettingsThunk()),
            getDismissedRecoverDataCard(),
        ]).then(() => setReady(true));
    }, []);

    useSearchParamsEffect(
        (params) => {
            if (params.get('action') === 'recover-data' && keyReactivationRequests.length) {
                setReactivateKeyModalOpen(true);
                params.delete('action');
                return params;
            }
        },
        [keyReactivationRequests.length]
    );

    const [{ hasSentinelRecoveryRules }] = useHasSentinelRecoveryRules();
    const showRecoverDataBanner = !!keyReactivationRequests.length && hasDismissedRecoverDataCard?.Value === false;

    const getScoreSection = () => {
        if (hasSentinelRecoveryRules) {
            return <SentinelBanner variant={variant} />;
        }
        if (showRecoverDataBanner) {
            return <RecoveryScoreRow variant={variant} />;
        }
        return <RecoveryScoreBanner variant={variant} />;
    };

    return (
        <div className="flex flex-column gap-8">
            {renderReactivateKeys && (
                <ReactivateKeysModal keyReactivationRequests={keyReactivationRequests} {...reactivateKeyProps} />
            )}
            {renderConfirm && <RecoverDataConfirmModal {...confirmProps} />}
            {ready && showRecoverDataBanner && (
                <RecoverDataBanner
                    onReactivate={() => setReactivateKeyModalOpen(true)}
                    onDismiss={() => setDismissConfirmModalOpen(true)}
                />
            )}
            {ready ? getScoreSection() : <RecoveryScoreBanner variant={variant} loading />}
        </div>
    );
};
