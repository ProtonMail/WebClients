import { useUser } from '@proton/account/user/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { useMultiSubscriptionContextWithLoading } from '@proton/payments-hooks/react-extensions/useMultiSubscriptionContextWithLoading';

import useOfferFlags from '../../hooks/useOfferFlags';
import type { Operation } from '../../interface';
import { passFamilyPlan2024YearlyConfig } from './configuration';
import { getIsEligible } from './eligibility';

export const usePassFamilyPlan2024Yearly = (): Operation => {
    const [user, loadingUser] = useUser();
    const protonConfig = useConfig();
    const [multiSubscriptionContext, loadingMultiSubscriptionContext] = useMultiSubscriptionContextWithLoading();
    const { isActive, loading: flagsLoading } = useOfferFlags(passFamilyPlan2024YearlyConfig);
    const isLoading = flagsLoading || loadingUser || loadingMultiSubscriptionContext;
    const isEligible = getIsEligible({
        multiSubscriptionContext,
        user,
        protonConfig,
        offerConfig: passFamilyPlan2024YearlyConfig,
    });
    const isValid = isEligible && isActive;

    return { isValid, config: passFamilyPlan2024YearlyConfig, isLoading, isEligible };
};
