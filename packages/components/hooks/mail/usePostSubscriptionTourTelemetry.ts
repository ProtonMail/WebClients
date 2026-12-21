import { useUser } from '@proton/account/user/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useTelemetrySubscriptions } from '@proton/payments-hooks/ui/hooks/useSubscriptionForApp';
import { TelemetryMeasurementGroups, type TelemetryPostSubscriptionTourEvents } from '@proton/shared/lib/api/telemetry';
import { sendTelemetryReportWithBaseDimensions } from '@proton/shared/lib/helpers/metrics';
import type { Optional } from '@proton/shared/lib/interfaces/utils';

import type { PostSubscriptionFlowName } from '../../containers/payments/subscription/postSubscription/interface';

export const usePostSubscriptionTourTelemetry = () => {
    const api = useApi();
    const [user] = useUser();
    const telemetrySubscriptions = useTelemetrySubscriptions();
    const [userSettings] = useUserSettings();

    return (options: Options) =>
        sendTelemetryReportWithBaseDimensions({
            api,
            user,
            ...telemetrySubscriptions,
            userSettings,
            measurementGroup: TelemetryMeasurementGroups.postSubscriptionTourEvents,
            event: options.event,
            dimensions: 'dimensions' in options ? options.dimensions : undefined,
            delay: false,
        });
};

type Options =
    | {
          event: TelemetryPostSubscriptionTourEvents.post_subscription_action;
          dimensions: Optional<Pick<Dimensions, 'postSubscriptionAction' | 'flow' | 'upsellRef'>, 'upsellRef'>;
      }
    | {
          event: TelemetryPostSubscriptionTourEvents.start_feature_tour;
          dimensions: Pick<Dimensions, 'origin'>;
      }
    | {
          event: TelemetryPostSubscriptionTourEvents.quit_feature_tour;
          dimensions: Pick<
              Dimensions,
              'origin' | 'activatedStepShortDomain' | 'activatedStepAutoDelete' | 'activatedStepDarkWebMonitoring'
          >;
      }
    | {
          event: TelemetryPostSubscriptionTourEvents.finish_feature_tour;
          dimensions: Pick<
              Dimensions,
              'origin' | 'activatedStepShortDomain' | 'activatedStepAutoDelete' | 'activatedStepDarkWebMonitoring'
          >;
      }
    | {
          event: TelemetryPostSubscriptionTourEvents.replaced_default_short_domain_address;
          dimensions: Pick<Dimensions, 'isForCustomDomain'>;
      };

type Dimensions = {
    plan: string;
    flow: PostSubscriptionFlowName;
    upsellRef: string;
    postSubscriptionAction: 'startFeatureTour' | 'remindMeLater' | 'closeModal' | 'createLabel' | 'createFolder';
    /**
     * value should always be defined
     * `undefined` is added to match type of origin value in featureTourState
     */
    origin: 'postSubscription' | 'drawer' | undefined;
    activatedStepShortDomain: 'yes' | 'no';
    activatedStepAutoDelete: 'yes' | 'no';
    activatedStepDarkWebMonitoring: 'yes' | 'no';
    isForCustomDomain: 'yes' | 'no';
};
