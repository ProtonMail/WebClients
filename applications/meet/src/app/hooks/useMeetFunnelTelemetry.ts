import { useUser } from '@proton/account/user/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useTelemetrySubscriptions } from '@proton/payments-hooks/ui/hooks/useSubscriptionForApp';
import { TelemetryMeasurementGroups, TelemetryMeetFunnelTelemetry } from '@proton/shared/lib/api/telemetry';
import { sendTelemetryReportWithBaseDimensions } from '@proton/shared/lib/helpers/metrics';

export const useMeetFunnelTelemetry = () => {
    const api = useApi();
    const [user] = useUser();
    const telemetrySubscriptions = useTelemetrySubscriptions();
    const [userSettings] = useUserSettings();

    const sendMeetOpened = () => {
        void sendTelemetryReportWithBaseDimensions({
            api,
            user,
            ...telemetrySubscriptions,
            userSettings,
            measurementGroup: TelemetryMeasurementGroups.meetFunnelTelemetry,
            event: TelemetryMeetFunnelTelemetry.meet_opened,
            delay: false,
        });
    };

    return {
        sendMeetOpened,
    };
};
