import { useUser } from '@proton/account/user/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useConfig } from '@proton/app-context/useConfig';
import { useTelemetrySubscriptions } from '@proton/payments-hooks/ui/hooks/useSubscriptionForApp';
import type { PLANS } from '@proton/payments/core/constants';
import { type TelemetryAlwaysOnUpsellEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import { normalizeProduct } from '@proton/shared/lib/apps/product';
import { sendTelemetryReportWithBaseDimensions } from '@proton/shared/lib/helpers/metrics';

type TelemetryDimensions<T extends TelemetryAlwaysOnUpsellEvents> =
    T extends TelemetryAlwaysOnUpsellEvents.userSubscribed ? { plan: PLANS } : {};

export const useAlwaysOnUpsellTelemetry = () => {
    const api = useApi();
    const [user] = useUser();
    const telemetrySubscriptions = useTelemetrySubscriptions();
    const [userSettings] = useUserSettings();
    const { APP_NAME } = useConfig();

    return <T extends TelemetryAlwaysOnUpsellEvents>(event: T, dimensions: TelemetryDimensions<T>) =>
        sendTelemetryReportWithBaseDimensions({
            api,
            user,
            ...telemetrySubscriptions,
            userSettings,
            measurementGroup: TelemetryMeasurementGroups.alwaysOnUpsell,
            event,
            dimensions: {
                ...dimensions,
                product: normalizeProduct(APP_NAME),
            },
            delay: false,
        });
};
