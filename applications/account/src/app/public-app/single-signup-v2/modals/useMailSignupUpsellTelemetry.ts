import { useApi } from '@proton/app-context/useApi';
import { TelemetryMailTrial2024UpsellModal, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics';
import noop from '@proton/utils/noop';

import { trackSignupPromoAnswered } from '../telemetry/signupFunnelEvents';

export type SignupUpsellTelemetryHook = {
    noThanks: () => Promise<void>;
    upsell: () => Promise<void>;
    /** The offer was taken and applied: `upsell` is sent before, when the button is clicked */
    upsellConfirmed?: () => void;
    close: () => Promise<void>;
};

const useMailSignupUpsellTelemetry = (): SignupUpsellTelemetryHook => {
    const unauthApi = useApi();
    const sendTelemetry = (event: TelemetryMailTrial2024UpsellModal) => {
        return sendTelemetryReport({
            api: unauthApi,
            measurementGroup: TelemetryMeasurementGroups.mailSignup,
            event,
            delay: false,
        }).catch(noop);
    };
    return {
        noThanks: () => {
            trackSignupPromoAnswered('decline');
            return sendTelemetry(TelemetryMailTrial2024UpsellModal.noThanks);
        },
        upsell: () => {
            return sendTelemetry(TelemetryMailTrial2024UpsellModal.upsell);
        },
        upsellConfirmed: () => {
            trackSignupPromoAnswered('accept');
        },
        close: () => {
            trackSignupPromoAnswered('close');
            return sendTelemetry(TelemetryMailTrial2024UpsellModal.closeModal);
        },
    };
};

export default useMailSignupUpsellTelemetry;
