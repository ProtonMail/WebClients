import { useEffect } from 'react';

import { useShowDashboard, useShowDriveDashboard } from '@proton/account/dashboard/useShowDashboard';
import { useUser } from '@proton/account/user/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useSubscriptionForApp } from '@proton/payments-hooks/ui/hooks/useSubscriptionForApp';
import { getPlanName } from '@proton/payments/core/subscription/helpers';
import { TelemetryAccountDashboardEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics';

import { getTelemetryUserTier } from '../../../helpers/getTelemetryUserTier';
import useShowVPNDashboard from '../../../hooks/useShowVPNDashboard';

const DashboardPageLoadTelemetry = ({ app }: { app: APP_NAMES }) => {
    const api = useApi();
    const [user] = useUser();
    const [subscription, loadingSubscription] = useSubscriptionForApp(app);
    const { showDashboard } = useShowDashboard(app);
    const { canShowDashboard: canShowDriveDashboard } = useShowDriveDashboard(app);
    const { canShowVPNDashboard } = useShowVPNDashboard(app);
    const canShowDashboard = showDashboard || canShowDriveDashboard || canShowVPNDashboard;

    const sendTelemetry = async () => {
        await sendTelemetryReport({
            api,
            measurementGroup: TelemetryMeasurementGroups.accountDashboard,
            event: TelemetryAccountDashboardEvents.pageLoad,
            dimensions: {
                app,
                user_tier: getTelemetryUserTier(user),
                plan: getPlanName(subscription) ?? 'free',
                billing_cycle: subscription?.Cycle?.toString(),
            },
            delay: false,
        });
    };

    useEffect(() => {
        if (canShowDashboard && !loadingSubscription) {
            void sendTelemetry();
        }
    }, [canShowDashboard, loadingSubscription]);

    return null;
};

export default DashboardPageLoadTelemetry;
