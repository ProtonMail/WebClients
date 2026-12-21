import { useUser } from '@proton/account/user/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useTelemetrySubscriptions } from '@proton/payments-hooks/ui/hooks/useSubscriptionForApp';
import {
    type TelemetryEvents,
    TelemetryMailDrivePostSignupOneDollarEvents,
    TelemetryMeasurementGroups,
} from '@proton/shared/lib/api/telemetry';
import { sendTelemetryReportWithBaseDimensions } from '@proton/shared/lib/helpers/metrics';
import type { SimpleMap } from '@proton/shared/lib/interfaces/utils';

import { getOfferAgeTelemetryCategory } from '../postSignupOffersHelpers';

export const useMailPostSignupOneDollarTelemetry = () => {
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
            measurementGroup: TelemetryMeasurementGroups.mailPostSignupOneDollar,
            event,
            dimensions,
            delay: false,
        });
    };

    const sendReportAutomaticModalOpen = (daysSinceOffer: number) => {
        sendReport(TelemetryMailDrivePostSignupOneDollarEvents.automaticModalOpen, {
            daysSinceOffer: getOfferAgeTelemetryCategory(daysSinceOffer),
        });
    };

    const sendReportClickUpsellButton = (daysSinceOffer: number) => {
        sendReport(TelemetryMailDrivePostSignupOneDollarEvents.clickUpsellButton, {
            daysSinceOffer: getOfferAgeTelemetryCategory(daysSinceOffer),
        });
    };

    const sendReportClickTopNavbar = (daysSinceOffer: number) => {
        sendReport(TelemetryMailDrivePostSignupOneDollarEvents.clickTopNavbar, {
            daysSinceOffer: getOfferAgeTelemetryCategory(daysSinceOffer),
        });
    };

    const sendReportCloseOffer = (daysSinceOffer: number) => {
        sendReport(TelemetryMailDrivePostSignupOneDollarEvents.closeOffer, {
            daysSinceOffer: getOfferAgeTelemetryCategory(daysSinceOffer),
        });
    };

    const sendReportUserSubscribed = (daysSinceOffer: number) => {
        sendReport(TelemetryMailDrivePostSignupOneDollarEvents.userSubscribed, {
            daysSinceOffer: getOfferAgeTelemetryCategory(daysSinceOffer),
        });
    };

    return {
        sendReportAutomaticModalOpen,
        sendReportClickUpsellButton,
        sendReportClickTopNavbar,
        sendReportCloseOffer,
        sendReportUserSubscribed,
    };
};
