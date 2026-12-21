import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';

import useOfferFlags from '../../hooks/useOfferFlags';
import type { Operation } from '../../interface';
import { mailTrial2023Config } from './configuration';
import { getIsEligible } from './eligibility';

export const useMailTrial2023 = (): Operation => {
    const [subscriptions = [], loadingSubscriptions] = useAllSubscriptions();
    const { isActive, loading: flagsLoading } = useOfferFlags(mailTrial2023Config);
    const isLoading = flagsLoading || loadingSubscriptions;
    const isEligible = getIsEligible({ subscriptions });
    const isValid = isEligible && isActive;

    return { isValid, config: mailTrial2023Config, isLoading, isEligible };
};
