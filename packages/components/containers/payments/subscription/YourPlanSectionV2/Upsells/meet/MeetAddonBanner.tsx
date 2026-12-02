import { c } from 'ttag';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { usePlans } from '@proton/account/plans/hooks';
import { Button } from '@proton/atoms/Button/Button';
import { DashboardGrid } from '@proton/atoms/DashboardGrid/DashboardGrid';
import { useMultiSubscriptionContext } from '@proton/payments-hooks/react-extensions/useMultiSubscriptionContext';
import { useSubscriptionModal } from '@proton/payments-hooks/subscription/subscriptionModalContext';
import { ADDON_PREFIXES, PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { getPreferredCurrency } from '@proton/payments/core/currencies';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import { getSubscriptionSupportingAddon } from '@proton/payments/core/plan/addons';
import { getSimplePriceString } from '@proton/payments/core/price-format';
import { getPlanName } from '@proton/payments/core/subscription/helpers';
import { getPlansMap } from '@proton/payments/core/subscription/plans-map-wrapper';
import { SelectedPlan } from '@proton/payments/core/subscription/selected-plan';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import { getAddonNameByPlan } from '@proton/shared/lib/payments/plan/helpers';

import NewBadge from '../../../../../../components/newBadge/NewBadge';
import { PlanIcon } from '../../PlanIcon';
import PlanIconName from '../../PlanIconName';
import UpsellMultiBox from '../UpsellMultiBox';

const MeetAddonBanner = () => {
    const [openSubscriptionModal, loadingSubscriptionModal] = useSubscriptionModal();
    const multiSubscriptionContext = useMultiSubscriptionContext();
    const [entitlements, loadingEntitlements] = useEntitlementChecksForOrgAndUser();
    const subscriptionSupportingMeetAddon = getSubscriptionSupportingAddon(
        multiSubscriptionContext.subscriptions,
        ADDON_PREFIXES.MEET
    );
    const [plansResult] = usePlans();

    const plans = plansResult?.plans ?? [];
    const preferredCurrency = subscriptionSupportingMeetAddon
        ? getPreferredCurrency({ multiSubscriptionContext, plans })
        : undefined;
    const plansMap = preferredCurrency ? getPlansMap(plans, preferredCurrency, true) : undefined;

    const currentPlanName = subscriptionSupportingMeetAddon ? getPlanName(subscriptionSupportingMeetAddon) : undefined;
    const meetAddonName = currentPlanName ? getAddonNameByPlan(ADDON_PREFIXES.MEET, currentPlanName) : undefined;
    const meetAddon = meetAddonName && plansMap ? plansMap[meetAddonName] : undefined;
    const cycle = subscriptionSupportingMeetAddon?.Cycle;
    const monthlyPrice = meetAddon && cycle ? (meetAddon.Pricing[cycle] ?? 0) / cycle : 0;
    const priceString = preferredCurrency ? getSimplePriceString(preferredCurrency, monthlyPrice) : '';

    const handleGetPlan = () => {
        if (!subscriptionSupportingMeetAddon || !plansMap) {
            return;
        }

        const selectedPlan = SelectedPlan.createFromSubscription(subscriptionSupportingMeetAddon, plansMap);

        void openSubscriptionModal({
            step: SUBSCRIPTION_STEPS.CHECKOUT,
            disablePlanSelection: true,
            disableCycleSelector: true,
            planIDs: selectedPlan.setMeetCount(selectedPlan.getTotalUsers()).planIDs,
        });
    };

    if (!meetAddon || loadingEntitlements || entitlements.hasEntitlement(EntitlementName.FlagsMeet)) {
        return null;
    }

    const plan = PLANS.MEET_BUSINESS;
    const planName = PLAN_NAMES[plan];

    return (
        <DashboardGrid>
            <UpsellMultiBox
                header={
                    <PlanIconName
                        logo={<PlanIcon planName={plan} />}
                        topLine={
                            <>
                                {c('Meet_launch').t`Talk privately with ${planName}`}{' '}
                                <span className="inline-flex">
                                    <NewBadge className="px-1" />
                                </span>
                            </>
                        }
                        bottomLine={c('Meet_launch')
                            .t`Confidential video conferencing for the conversations that matter. Only ${priceString} more each month.`}
                    />
                }
                headerActionArea={
                    <Button color="norm" shape="outline" loading={loadingSubscriptionModal} onClick={handleGetPlan}>
                        {c('Meet_launch').t`Add ${planName}`}
                    </Button>
                }
                style="card"
            />
        </DashboardGrid>
    );
};

export default MeetAddonBanner;
