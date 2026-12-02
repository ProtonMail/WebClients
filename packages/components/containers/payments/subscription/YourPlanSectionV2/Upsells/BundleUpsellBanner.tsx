import { c } from 'ttag';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useEntitlementCatalog } from '@proton/account/entitlementCatalog/hooks';
import { usePlans } from '@proton/account/plans/hooks';
import { useUser } from '@proton/account/user/hooks';
import { Button } from '@proton/atoms/Button/Button';
import { DashboardGridSection } from '@proton/atoms/DashboardGrid/DashboardGrid';
import { IcArrowRight } from '@proton/icons/icons/IcArrowRight';
import { useMultiSubscriptionContext } from '@proton/payments-hooks/react-extensions/useMultiSubscriptionContext';
import { useSubscriptionModal } from '@proton/payments-hooks/subscription/subscriptionModalContext';
import { CYCLE, PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { getSimplePriceString } from '@proton/payments/core/price-format';
import { getPricePerCycle } from '@proton/payments/core/price-helpers';
import { hasFreeOrPlus } from '@proton/payments/core/subscription/helpers';
import { getPlanByName } from '@proton/payments/core/subscription/plans-map-wrapper';
import { canPurchasePlan } from '@proton/payments/core/subscription/purchase-eligibility';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import { getExploreText } from '@proton/shared/lib/apps/i18n';

import getBoldFormattedText from '../../../../../helpers/getBoldFormattedText';
import useLoad from '../../../../../hooks/useLoad';
import { PromotionBanner } from '../../../../banner/PromotionBanner';
import { upsellBannerCycles } from '../../helpers/dashboard-upsells';
import bundleLogo from '../images/bundle.svg';

const BundleUpsellBanner = () => {
    const [user] = useUser();
    const [, loadingSubscriptions] = useAllSubscriptions();
    const [, loadingEntitlementCatalog] = useEntitlementCatalog();
    const multiSubscriptionContext = useMultiSubscriptionContext();
    const [openSubscriptionModal, loadingSubscriptionModal] = useSubscriptionModal();
    const plan = PLANS.BUNDLE;

    useLoad();

    const [plansResult, loadingPlans] = usePlans();
    const plans = plansResult?.plans;

    const loading = loadingSubscriptions || loadingEntitlementCatalog || loadingPlans;

    if (!plans || loading) {
        return null;
    }

    const { subscriptions } = multiSubscriptionContext;
    const currency = subscriptions[0]?.Currency || user?.Currency || 'USD';

    const bundle = getPlanByName(plansResult?.plans ?? [], plan, currency);
    const planPricePerCycle = getPricePerCycle(bundle, CYCLE.YEARLY) ?? 0;

    const priceString = bundle ? getSimplePriceString(currency, planPricePerCycle / CYCLE.YEARLY) : undefined;

    const showUnlimitedUpsellBanner =
        user.canPay &&
        subscriptions.every(hasFreeOrPlus) &&
        canPurchasePlan(multiSubscriptionContext, plan, upsellBannerCycles);

    if (!showUnlimitedUpsellBanner) {
        return null;
    }

    const handleGetPlan = () => {
        void openSubscriptionModal({
            step: SUBSCRIPTION_STEPS.PLAN_SELECTION,
            plan: plan,
        });
    };

    return (
        <DashboardGridSection spanAll="footer">
            <PromotionBanner
                rounded="lg"
                mode="banner"
                gradient="vertical"
                contentCentered={false}
                description={
                    <div className="flex flex-nowrap items-center gap-3 p-1">
                        <div className="flex shrink-0 items-center justify-center rounded-lg bg-norm p-2 flex-column md:flex-row flex-nowrap text-left">
                            <img src={bundleLogo} alt="" className="w-12 ratio-square" />
                        </div>
                        <div className="text-left">
                            <b className="color-hint text-sm text-semibold">{c('Info').t`Did you know?`}</b>
                            <p className="m-0 text-lg color-norm">
                                {priceString &&
                                    getBoldFormattedText(
                                        c('Info')
                                            .t`You can get our premium privacy services in one bundle—and it’s just **${priceString}/month**.`
                                    )}
                            </p>
                        </div>
                    </div>
                }
                cta={
                    <Button
                        color="norm"
                        shape="ghost"
                        className="flex items-center gap-1 flex-nowrap"
                        loading={loadingSubscriptionModal}
                        onClick={handleGetPlan}
                    >
                        {getExploreText(PLAN_NAMES[plan])}
                        <IcArrowRight className="shrink-0 rtl:mirror" />
                    </Button>
                }
            />
        </DashboardGridSection>
    );
};

export default BundleUpsellBanner;
