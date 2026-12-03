import { useEffect, useState } from 'react';

import { createHooks } from '@proton/redux-utilities/hooks';
import type { FreePlanDefault, Plan } from '@proton/shared/lib/payments/plan/interface';
import noop from '@proton/utils/noop';

import { getPlansThunk, selectPlans } from './index';

const hooks = createHooks(getPlansThunk, selectPlans);

export const usePlans = hooks.useValue;
export const useGetPlans = hooks.useGet;

/** The offer is read once, at mount: an offer that arrives later is not loaded. */
export const usePlansWithOffer = (
    offer?: string
): [{ plans: Plan[]; freePlan: FreePlanDefault } | undefined, boolean] => {
    const getPlans = useGetPlans();
    const [plansResult, setPlansResult] = useState<{ plans: Plan[]; freePlan: FreePlanDefault }>();
    const [loading, setLoading] = useState(Boolean(offer));

    useEffect(() => {
        if (!offer) {
            return;
        }
        getPlans({ offer })
            .then(setPlansResult)
            .catch(noop)
            .finally(() => setLoading(false));
    }, []);

    return [plansResult, loading];
};
