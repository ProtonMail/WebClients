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
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { hasFreeOrPlus } from '@proton/payments/core/subscription/helpers';
import { canPurchasePlan } from '@proton/payments/core/subscription/purchase-eligibility';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import { getExploreText } from '@proton/shared/lib/apps/i18n';
import {
    BRAND_NAME,
    CALENDAR_SHORT_APP_NAME,
    DOCS_SHORT_APP_NAME,
    DRIVE_SHORT_APP_NAME,
    LUMO_SHORT_APP_NAME,
    MAIL_SHORT_APP_NAME,
    MEET_SHORT_APP_NAME,
    PASS_SHORT_APP_NAME,
    SHEETS_SHORT_APP_NAME,
    VPN_SHORT_APP_NAME,
} from '@proton/shared/lib/constants';

import useLoad from '../../../../../../hooks/useLoad';
import { PromotionBanner } from '../../../../../banner/PromotionBanner';
import { upsellBannerCycles } from '../../../helpers/dashboard-upsells';
import { PlanIcon } from '../../PlanIcon';

const BundleUpsellBanner = () => {
    const [user] = useUser();
    const [, loadingSubscriptions] = useAllSubscriptions();
    const [, loadingEntitlementCatalog] = useEntitlementCatalog();
    const multiSubscriptionContext = useMultiSubscriptionContext();
    const [openSubscriptionModal, loadingSubscriptionModal] = useSubscriptionModal();
    const plan = PLANS.BUNDLE_PRO_2024;

    useLoad();

    const [plansResult, loadingPlans] = usePlans();
    const plans = plansResult?.plans;

    const loading = loadingSubscriptions || loadingEntitlementCatalog || loadingPlans;

    if (!plans || loading) {
        return null;
    }

    const showBanner =
        user.canPay &&
        multiSubscriptionContext.subscriptions.every(hasFreeOrPlus) &&
        canPurchasePlan(multiSubscriptionContext, plan, upsellBannerCycles);

    if (!showBanner) {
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
                        <PlanIcon planName={plan} />
                        <div className="text-left">
                            <b className="color-hint text-sm text-semibold">{c('Info').t`Did you know?`}</b>
                            <p className="m-0 text-lg color-norm">
                                {c('Upsell')
                                    .t`Everything you need to collaborate securely in a single subscription. Get access to ${BRAND_NAME} ${MAIL_SHORT_APP_NAME}, ${CALENDAR_SHORT_APP_NAME}, ${DRIVE_SHORT_APP_NAME}, ${DOCS_SHORT_APP_NAME}, ${SHEETS_SHORT_APP_NAME}, ${MEET_SHORT_APP_NAME}, ${VPN_SHORT_APP_NAME}, ${PASS_SHORT_APP_NAME} and ${LUMO_SHORT_APP_NAME} AI Assistant.`}{' '}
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
