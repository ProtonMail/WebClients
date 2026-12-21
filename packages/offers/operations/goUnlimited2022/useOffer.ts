import { useUser } from '@proton/account/user/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { useMultiSubscriptionContextWithLoading } from '@proton/payments-hooks/react-extensions/useMultiSubscriptionContextWithLoading';

import useOfferFlags from '../../hooks/useOfferFlags';
import type { Operation } from '../../interface';
import { goUnlimited2022Config } from './configuration';
import { getIsEligible } from './eligibility';

export const useGoUnlimited2022 = (): Operation => {
    const [user, userLoading] = useUser();
    const [multiSubscriptionContext, loadingMultiSubscriptionContext] = useMultiSubscriptionContextWithLoading();
    const { isActive, loading: flagsLoading } = useOfferFlags(goUnlimited2022Config);
    const protonConfig = useConfig();
    const isLoading = flagsLoading || userLoading || loadingMultiSubscriptionContext;
    const isEligible =
        getIsEligible({ user, multiSubscriptionContext, protonConfig, offerConfig: goUnlimited2022Config }) && isActive;
    const isValid = isEligible && isActive;

    return { isValid, config: goUnlimited2022Config, isLoading, isEligible };
};
