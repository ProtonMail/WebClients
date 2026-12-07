import { useMemo } from 'react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useEntitlementCatalog } from '@proton/account/entitlementCatalog/hooks';
import { useUser } from '@proton/account/user/hooks';
import type { PLANS } from '@proton/payments/core/constants';
import { canOfferPlanForMissingApp } from '@proton/payments/core/subscription/missing-app-upsell';
import type { APP_NAMES } from '@proton/shared/lib/constants';

import { useMultiSubscriptionContext } from '../../react-extensions/useMultiSubscriptionContext';

export const useCanOfferPlanForMissingApp = (app: APP_NAMES, plan: PLANS): [boolean, boolean] => {
    const [user] = useUser();
    const [, loadingSubscriptions] = useAllSubscriptions();
    const [, loadingEntitlementCatalog] = useEntitlementCatalog();
    const context = useMultiSubscriptionContext();

    const canOffer = useMemo(
        () => canOfferPlanForMissingApp({ app, plan, context, isFree: user.isFree }),
        [app, plan, context, user.isFree]
    );

    return [canOffer, loadingSubscriptions || loadingEntitlementCatalog];
};
