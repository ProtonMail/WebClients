import type { APP_NAMES } from '@proton/shared/lib/constants';

import { CYCLE, type PLANS } from '../constants';
import type { PlanIDs } from '../interface';
import type { MultiSubscriptionContext } from './multi-subscription-context';
import { getGrantedProductFlags, getPurchaseOutcome, isPlanOffered } from './purchase-eligibility';
import { isMissingAppProduct } from './subscription-for-app';

const upsellCycles = [CYCLE.MONTHLY, CYCLE.YEARLY, CYCLE.TWO_YEARS];

export const purchaseKeepsEveryProduct = (context: MultiSubscriptionContext, planIDs: PlanIDs): boolean => {
    const outcome = getPurchaseOutcome(context, planIDs);
    if (outcome.type !== 'replaces') {
        return outcome.type === 'new-subscription';
    }

    const purchasedProducts = getGrantedProductFlags(context.entitlementCatalog, planIDs);
    return getGrantedProductFlags(context.entitlementCatalog, outcome.subscription).every((flag) =>
        purchasedProducts.includes(flag)
    );
};

export const canOfferPlanForMissingApp = ({
    app,
    plan,
    context,
    isFree,
}: {
    app: APP_NAMES;
    plan: PLANS;
    context: MultiSubscriptionContext;
    isFree: boolean;
}): boolean => {
    const planIDs = { [plan]: 1 };
    return (
        isMissingAppProduct({
            app,
            subscriptions: context.subscriptions,
            entitlementCatalog: context.entitlementCatalog,
            isFree,
        }) &&
        isPlanOffered(context, planIDs, upsellCycles) &&
        purchaseKeepsEveryProduct(context, planIDs)
    );
};
