import { useCallback } from 'react';

import { createHooks } from '@proton/redux-utilities/hooks';
import type { APP_NAMES } from '@proton/shared/lib/constants';

import { useDispatch } from '../store/hooks';
import { allSubscriptionsThunk, selectAllSubscriptions } from './index';
import { subscriptionForAppThunk } from './subscriptionForApp';

const hooks = createHooks(allSubscriptionsThunk, selectAllSubscriptions);

export const useAllSubscriptions = hooks.useValue;
export const useGetAllSubscriptions = hooks.useGet;

export const useGetSubscriptionForApp = () => {
    const dispatch = useDispatch();
    return useCallback((app: APP_NAMES) => dispatch(subscriptionForAppThunk(app)), [dispatch]);
};
