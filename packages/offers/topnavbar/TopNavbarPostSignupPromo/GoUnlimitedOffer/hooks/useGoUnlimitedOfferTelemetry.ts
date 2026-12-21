import { useUser } from '@proton/account/user/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useTelemetrySubscriptions } from '@proton/payments-hooks/ui/hooks/useSubscriptionForApp';
import type { TelemetryUnlimitedOffer2025 } from '@proton/shared/lib/api/telemetry';
import { type TelemetryEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { sendTelemetryReportWithBaseDimensions } from '@proton/shared/lib/helpers/metrics';
import type { SimpleMap } from '@proton/shared/lib/interfaces/utils';

import type { UnlimitedMessageType } from '../helpers/interface';

export const useGoUnlimitedOfferTelemetry = (app: APP_NAMES) => {
    const api = useApi();
    const [user] = useUser();
    const telemetrySubscriptions = useTelemetrySubscriptions();
    const [userSettings] = useUserSettings();

    const sendReport = (event: TelemetryEvents, dimensions?: SimpleMap<string>) => {
        void sendTelemetryReportWithBaseDimensions({
            api,
            user,
            ...telemetrySubscriptions,
            userSettings,
            measurementGroup: TelemetryMeasurementGroups.unlimitedOffer2025,
            event,
            dimensions,
            delay: false,
        });
    };

    const sendTelemetryReportGoUnlimited2025 = (action: TelemetryUnlimitedOffer2025, type: UnlimitedMessageType) => {
        sendReport(action, {
            appName: app,
            messageType: type,
        });
    };

    return {
        sendTelemetryReportGoUnlimited2025,
    };
};
