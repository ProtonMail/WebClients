import { useUser } from '@proton/account/user/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useTelemetrySubscriptions } from '@proton/payments-hooks/ui/hooks/useSubscriptionForApp';
import { TelemetryMeasurementGroups, type TelemetryPaidUsersNudge } from '@proton/shared/lib/api/telemetry';
import { sendTelemetryReportWithBaseDimensions } from '@proton/shared/lib/helpers/metrics';

import { OfferDuration, ReminderDates, type SupportedPlans } from '../helpers/interface';
import { isInWindow } from '../helpers/paidUserNudgeHelper';

const getSubscriptionAgeGroup = (subscriptionAge: number) => {
    if (!isInWindow(subscriptionAge)) {
        return 'unknown';
    }

    let value = 'unknown';
    Object.entries(ReminderDates).forEach((val) => {
        if (subscriptionAge >= val[1] && subscriptionAge <= val[1] + OfferDuration) {
            value = val[0];
        }
    });

    return value;
};

interface Props {
    plan: SupportedPlans;
}

export const usePaidUsersNudgeTelemetry = ({ plan }: Props) => {
    const api = useApi();
    const [user] = useUser();
    const telemetrySubscriptions = useTelemetrySubscriptions();
    const [userSettings] = useUserSettings();

    const sendPaidUserNudgeReport = (options: TelemetryOptions) => {
        void sendTelemetryReportWithBaseDimensions({
            api,
            user,
            ...telemetrySubscriptions,
            userSettings,
            measurementGroup: TelemetryMeasurementGroups.paidUsersNudge,
            event: options.event,
            dimensions: {
                subscriptionAge: getSubscriptionAgeGroup(options.dimensions.subscriptionAge),
                plan,
            },
            delay: false,
        });
    };

    return {
        sendPaidUserNudgeReport,
    };
};

type TelemetryOptions =
    | {
          event: TelemetryPaidUsersNudge.clickTopNavbar;
          dimensions: { subscriptionAge: number };
      }
    | {
          event: TelemetryPaidUsersNudge.clickUpsellButton;
          dimensions: { subscriptionAge: number };
      }
    | {
          event: TelemetryPaidUsersNudge.closeOffer;
          dimensions: { subscriptionAge: number };
      }
    | {
          event: TelemetryPaidUsersNudge.userSubscribed;
          dimensions: { subscriptionAge: number };
      }
    | {
          event: TelemetryPaidUsersNudge.clickHideOffer;
          dimensions: { subscriptionAge: number };
      };
