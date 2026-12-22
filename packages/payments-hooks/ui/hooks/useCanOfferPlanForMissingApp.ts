import { useMemo } from 'react';

import { useUser } from '@proton/account/user/hooks';
import type { PLANS } from '@proton/payments/core/constants';
import { canOfferPlanForMissingApp } from '@proton/payments/core/subscription/missing-app-upsell';
import type { APP_NAMES } from '@proton/shared/lib/constants';

import { useMultiSubscriptionContextWithLoading } from '../../react-extensions/useMultiSubscriptionContextWithLoading';

export const useCanOfferPlanForMissingApp = (app: APP_NAMES, plan: PLANS): [boolean, boolean] => {
    const [user] = useUser();
    const [context, loadingMultiSubscriptionContext] = useMultiSubscriptionContextWithLoading();

    const canOffer = useMemo(
        () => canOfferPlanForMissingApp({ app, plan, context, isFree: user.isFree }),
        [app, plan, context, user.isFree]
    );

    return [canOffer, loadingMultiSubscriptionContext];
};
