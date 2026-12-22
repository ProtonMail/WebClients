import { usePlans } from '@proton/account/plans/hooks';
import { useSubscription } from '@proton/account/subscription/hooks';
import { useUser } from '@proton/account/user/hooks';
import { Loader } from '@proton/atoms/Loader/Loader';
import SettingsSectionWide from '@proton/components/containers/account/SettingsSectionWide';
import { useUpsellsToDisplay } from '@proton/components/containers/payments/subscription/helpers/dashboard-upsells';
import UpsellPanels from '@proton/components/containers/payments/subscription/panels/UpsellPanels';
import useLoad from '@proton/components/hooks/useLoad';
import { useMultiSubscriptionContextWithLoading } from '@proton/payments-hooks/react-extensions/useMultiSubscriptionContextWithLoading';
import { useSubscriptionModalRaw } from '@proton/payments-hooks/subscription/subscriptionModalContext';
import { usePreferredPlansMap } from '@proton/payments-hooks/ui/hooks/usePreferredPlansMap';
import { PaymentsContextProvider } from '@proton/payments-ui/ui/context/PaymentContext';
import { FREE_PLAN } from '@proton/payments/core/subscription/freePlans';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { pick } from '@proton/shared/lib/helpers/object';

import './YourPlanSection.scss';

interface Props {
    app: APP_NAMES;
}

const UpgradeVpnSectionInner = ({ app }: Props) => {
    const [user] = useUser();
    const [plansResult, loadingPlans] = usePlans();
    const freePlan = plansResult?.freePlan || FREE_PLAN;
    const [subscription] = useSubscription();
    const [multiSubscriptionContext, loadingMultiSubscriptionContext] = useMultiSubscriptionContextWithLoading();
    const openSubscriptionModal = useSubscriptionModalRaw();
    const { plansMap, plansMapLoading } = usePreferredPlansMap();

    useLoad();

    const { upsells, loading: upsellsLoading } = useUpsellsToDisplay({
        app,
        subscription,
        plansMap,
        freePlan,
        openSubscriptionModal,
        user,
        multiSubscriptionContext,
        ...pick(user, ['canPay', 'isFree', 'hasPaidMail']),
    });

    const loading = loadingMultiSubscriptionContext || loadingPlans || plansMapLoading || upsellsLoading;

    if (!subscription || loading) {
        return <Loader />;
    }

    return (
        <SettingsSectionWide>
            <div className="grid-column-2 your-plan-section-container gap-8 pt-4" data-testid="vpn-upsell-panels">
                <UpsellPanels upsells={upsells} subscription={subscription} />
            </div>
        </SettingsSectionWide>
    );
};

const UpgradeVpnSection = (props: Props) => {
    return (
        <PaymentsContextProvider>
            <UpgradeVpnSectionInner {...props} />
        </PaymentsContextProvider>
    );
};

export default UpgradeVpnSection;
