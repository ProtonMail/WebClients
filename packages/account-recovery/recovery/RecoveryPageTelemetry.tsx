import { useEffect, useRef } from 'react';

import { useRecoveryState } from '@proton/account/safetyReview/recoveryState/useRecoveryState';

import { useRecoverySettingsTelemetry } from './recoverySettingsTelemetry';

const RecoveryPageTelemetry = () => {
    const { loading } = useRecoveryState();
    const { sendRecoveryPageLoad } = useRecoverySettingsTelemetry();
    const hasSentPageLoadRef = useRef(false);

    useEffect(() => {
        if (loading || hasSentPageLoadRef.current) {
            return;
        }

        sendRecoveryPageLoad();
        hasSentPageLoadRef.current = true;
    }, [loading, sendRecoveryPageLoad]);

    return null;
};

export default RecoveryPageTelemetry;
