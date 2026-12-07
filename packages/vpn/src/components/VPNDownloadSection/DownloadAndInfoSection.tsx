import type { ReactNode } from 'react';

import { c } from 'ttag';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useApi } from '@proton/app-context/useApi';
import { Button } from '@proton/atoms/Button/Button';
import {
    DashboardGrid,
    DashboardGridSection,
    DashboardGridSectionHeader,
} from '@proton/atoms/DashboardGrid/DashboardGrid';
import { Loader } from '@proton/atoms/Loader/Loader';
import { getDownloadAppText } from '@proton/components/containers/account/dashboard/shared/DashboardMoreInfoSection/helpers';
import { getTelemetryUserTier } from '@proton/components/helpers/getTelemetryUserTier';
import { useSubscriptionModal } from '@proton/payments-hooks/subscription/subscriptionModalContext';
import { useCanOfferPlanForMissingApp } from '@proton/payments-hooks/ui/hooks/useCanOfferPlanForMissingApp';
import { useSubscriptionForApp } from '@proton/payments-hooks/ui/hooks/useSubscriptionForApp';
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import { TelemetryAccountDashboardEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import { APPS, type APP_NAMES, VPN_APP_NAME, VPN_CONNECTIONS } from '@proton/shared/lib/constants';
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics';

import { DownloadSection } from './DownloadSection';
import { GetMoreSection } from './GetMoreSection';

export const VPNDownloadAndInfoSection = ({ app }: { app: APP_NAMES }) => {
    const api = useApi();
    const [user] = useUser();
    const [allSubscriptions] = useAllSubscriptions();
    const [vpnSubscription] = useSubscriptionForApp(APPS.PROTONVPN_SETTINGS);
    const [openSubscriptionModal, loadingSubscriptionModal] = useSubscriptionModal();
    const plan = allSubscriptions?.length ? PLANS.BUNDLE : PLANS.VPN2024;
    const [canOfferPlan, loadingCanOfferPlan] = useCanOfferPlanForMissingApp(APPS.PROTONVPN_SETTINGS, plan);

    const handleExplorePlans = () => {
        void openSubscriptionModal({
            step: SUBSCRIPTION_STEPS.CHECKOUT,
            plan: plan,
            onMount: () => {
                void sendTelemetryReport({
                    api,
                    delay: false,
                    event: TelemetryAccountDashboardEvents.upgradeButtonClick,
                    measurementGroup: TelemetryMeasurementGroups.accountDashboard,
                    dimensions: {
                        app,
                        billing_cycle: vpnSubscription?.Cycle?.toString() ?? undefined,
                        user_tier: getTelemetryUserTier(user),
                    },
                });
            },
        });
    };

    if (loadingCanOfferPlan) {
        return <Loader />;
    }

    const upgradeButton = (
        <Button
            size="small"
            shape="underline"
            color="norm"
            onClick={handleExplorePlans}
            loading={loadingSubscriptionModal}
            data-testid="cta:upgrade-plan"
            key="upgrade-button"
        >
            {c('specialoffer: Link').t`Upgrade`}
        </Button>
    );

    let downloadsSubtitle: ReactNode;
    if (user.canPay) {
        const vpnPlusOrUnlimited = PLAN_NAMES[plan];
        downloadsSubtitle = canOfferPlan
            ? c('Title').jt`Connect to ${VPN_CONNECTIONS} devices at once with ${vpnPlusOrUnlimited}. ${upgradeButton}`
            : c('Title').t`Start protecting your devices with the ${VPN_APP_NAME} app.`;
    }

    return (
        <DashboardGrid columns={2}>
            <DashboardGridSection position="header-left">
                <DashboardGridSectionHeader title={getDownloadAppText(VPN_APP_NAME)} subtitle={downloadsSubtitle} />
            </DashboardGridSection>
            <DashboardGridSection position="content-left">
                <DownloadSection />
            </DashboardGridSection>
            <DashboardGridSection position="header-right">
                <DashboardGridSectionHeader title={c('Title').t`Get more from your VPN`} />
            </DashboardGridSection>
            <DashboardGridSection position="content-right">
                <GetMoreSection />
            </DashboardGridSection>
        </DashboardGrid>
    );
};
