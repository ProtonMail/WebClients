import { useUser } from '@proton/account/user/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useConfig } from '@proton/app-context/useConfig';
import { useTelemetrySubscriptions } from '@proton/payments-hooks/ui/hooks/useSubscriptionForApp';
import type { TelemetryUnlimitedToDuoOffer } from '@proton/shared/lib/api/telemetry';
import { TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import { normalizeProduct } from '@proton/shared/lib/apps/product';
import { sendTelemetryReportWithBaseDimensions } from '@proton/shared/lib/helpers/metrics';

import type { UnlimitedToDuoMessageType } from '../helpers/interface';

export const useUnlimitedToDuoOfferTelemetry = () => {
    const api = useApi();
    const [user] = useUser();
    const telemetrySubscriptions = useTelemetrySubscriptions();
    const [userSettings] = useUserSettings();
    const { APP_NAME } = useConfig();

    const sendTelemetryReportUnlimitedToDuo = (options: TelemetryOptions) => {
        void sendTelemetryReportWithBaseDimensions({
            api,
            user,
            ...telemetrySubscriptions,
            userSettings,
            measurementGroup: TelemetryMeasurementGroups.unlimitedToDuoOffer,
            event: options.event,
            dimensions: {
                messageType: options.dimensions.messageType,
                product: normalizeProduct(APP_NAME),
            },
            delay: false,
        });
    };

    return { sendTelemetryReportUnlimitedToDuo };
};

type TelemetryOptions =
    | {
          event: TelemetryUnlimitedToDuoOffer.clickHideOffer;
          dimensions: { messageType: UnlimitedToDuoMessageType };
      }
    | {
          event: TelemetryUnlimitedToDuoOffer.clickUpsellButton;
          dimensions: { messageType: UnlimitedToDuoMessageType };
      }
    | {
          event: TelemetryUnlimitedToDuoOffer.clickTopNavbar;
          dimensions: { messageType: UnlimitedToDuoMessageType };
      }
    | {
          event: TelemetryUnlimitedToDuoOffer.closeOffer;
          dimensions: { messageType: UnlimitedToDuoMessageType };
      }
    | {
          event: TelemetryUnlimitedToDuoOffer.userSubscribed;
          dimensions: { messageType: UnlimitedToDuoMessageType };
      };
