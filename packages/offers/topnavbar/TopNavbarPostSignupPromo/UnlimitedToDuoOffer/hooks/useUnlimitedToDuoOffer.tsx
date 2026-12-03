import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useEntitlementCatalog } from '@proton/account/entitlementCatalog/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { FeatureCode } from '@proton/features/interface';
import useFeature from '@proton/features/useFeature';
import { useMultiSubscriptionContext } from '@proton/payments-hooks/react-extensions/useMultiSubscriptionContext';
import { getAppFromPathnameSafe } from '@proton/shared/lib/apps/slugHelper';
import { useFlag } from '@proton/unleash/useFlag';

import type { OfferHookReturnValue } from '../../common/helpers/interface';
import { getIsEligible } from '../helpers/eligibility';

export const useUnlimitedToDuoOffer = (): OfferHookReturnValue => {
    const protonConfig = useConfig();
    const [user, userLoading] = useUser();
    const [, subscriptionsLoading] = useAllSubscriptions();
    const [, entitlementCatalogLoading] = useEntitlementCatalog();
    const multiSubscriptionContext = useMultiSubscriptionContext();
    const isWaitingForCatalog = multiSubscriptionContext.subscriptions.length > 0 && entitlementCatalogLoading;
    const parentApp = getAppFromPathnameSafe(window.location.pathname);
    const isUnlimitedToDuoPermanentOffer = useFlag('UnlimitedToDuoPermanentOffer');
    const { feature, loading } = useFeature(FeatureCode.HideUnlimitedToDuoPermanentOffer);

    return {
        isEligible:
            isUnlimitedToDuoPermanentOffer &&
            !feature?.Value &&
            getIsEligible({ user, multiSubscriptionContext, protonConfig, parentApp }),
        isLoading: userLoading || subscriptionsLoading || isWaitingForCatalog || !!loading,
        openSpotlight: false,
    };
};
