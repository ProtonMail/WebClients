import { useEffect, useState } from 'react';

import { checkHasLockedDataThunk } from '@proton/account/inactiveKeys/actions';
import { useInactiveKeys } from '@proton/account/inactiveKeys/hooks';
import { useHasSentinelRecoveryRules } from '@proton/account/recovery/sentinelHooks';
import { userSettingsThunk } from '@proton/account/userSettings';
import useModalState, { useModalStateWithData } from '@proton/components/components/modalTwo/useModalState';
import { SettingsLayoutVariant } from '@proton/components/containers/layout/interface';
import useSearchParamsEffect from '@proton/components/hooks/useSearchParamsEffect';
import { FeatureCode } from '@proton/features/interface';
import useFeature from '@proton/features/useFeature';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { TelemetryRecoverySettingsEvents } from '@proton/shared/lib/api/telemetry';

import RecoverDataBanner from './RecoverDataBanner';
import RecoverDataConfirmModal from './RecoverDataConfirmModal';
import RecoveryScoreBanner from './RecoveryScoreBanner/RecoveryScoreBanner';
import RecoveryScoreRow from './RecoveryScoreBanner/RecoveryScoreRow';
import SentinelBanner from './SentinelBanner/SentinelBanner';
import ReactivateKeysModal from './reactivateKeys/ReactivateKeysModal';
import type { ReactivateKeysEntryPoint } from './reactivateKeys/interface';
import { useRecoveryEventTelemetry } from './recoverySettingsTelemetry';

interface Props {
    variant?: SettingsLayoutVariant;
}
export const OverviewSection = ({ variant = SettingsLayoutVariant.Card }: Props) => {
    const dispatch = useDispatch();
    const keyReactivationRequests = useInactiveKeys();
    const { sendRecoveryEvent, sendRecoveryEventOnce } = useRecoveryEventTelemetry();

    const [{ data: entryPoint, ...reactivateKeyProps }, openReactivateKeysModal, renderReactivateKeys] =
        useModalStateWithData<ReactivateKeysEntryPoint>();
    const [confirmProps, setDismissConfirmModalOpen, renderConfirm] = useModalState();

    const { feature: hasDismissedRecoverDataCard, get: getDismissedRecoverDataCard } = useFeature(
        FeatureCode.DismissedRecoverDataCard
    );
    // Wait until everything that picks the banners is known, so they appear once and don't swap afterwards.
    // The inactive keys are only complete once every key has been decrypted, since the key thunks fill them in.
    const [ready, setReady] = useState(false);
    useEffect(() => {
        const lockedDataPromise = dispatch(checkHasLockedDataThunk()).then((hasLockedData) => {
            sendRecoveryEvent(TelemetryRecoverySettingsEvents.recovery_overview_loaded, { locked_data: hasLockedData });
        });
        // allSettled: a failure still shows the page, e.g. a failed flag fetch falls back to the full score banner
        void Promise.allSettled([lockedDataPromise, dispatch(userSettingsThunk()), getDismissedRecoverDataCard()]).then(
            () => setReady(true)
        );
    }, []);

    useSearchParamsEffect(
        (params) => {
            if (params.get('action') === 'recover-data' && keyReactivationRequests.length) {
                openReactivateKeysModal('direct_link');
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

    const handleReactivate = () => {
        sendRecoveryEventOnce(TelemetryRecoverySettingsEvents.locked_data_banner_unlock_click);
        openReactivateKeysModal('banner');
    };

    const handleDismiss = () => {
        sendRecoveryEventOnce(TelemetryRecoverySettingsEvents.locked_data_banner_hide_click);
        setDismissConfirmModalOpen(true);
    };

    return (
        <div className="flex flex-column gap-8">
            {renderReactivateKeys && (
                <ReactivateKeysModal
                    keyReactivationRequests={keyReactivationRequests}
                    entryPoint={entryPoint}
                    {...reactivateKeyProps}
                />
            )}
            {renderConfirm && (
                <RecoverDataConfirmModal
                    {...confirmProps}
                    onDismissalCanceled={() =>
                        sendRecoveryEventOnce(TelemetryRecoverySettingsEvents.dismissal_canceled)
                    }
                    onDismissalConfirmed={() =>
                        sendRecoveryEventOnce(TelemetryRecoverySettingsEvents.dismissal_confirmed)
                    }
                />
            )}
            {ready && showRecoverDataBanner && (
                <RecoverDataBanner onReactivate={handleReactivate} onDismiss={handleDismiss} />
            )}
            {ready ? getScoreSection() : <RecoveryScoreBanner variant={variant} loading />}
        </div>
    );
};
