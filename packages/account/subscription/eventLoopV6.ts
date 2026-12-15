import type { ProtonDispatch } from '@proton/redux-shared-store-types/interface';
import { CacheType } from '@proton/redux-utilities/interface';
import noop from '@proton/utils/noop';

import type { CoreEventLoopV6Callback } from '../coreEventLoop/interface';
import { userThunk } from '../user';
import { selectSubscription, subscriptionThunk } from './index';

/*
 * subscriptionThunk requests the full list of subscriptions (payments/v5/subscription) only when the user has
 * HasMultipleSubscriptions. The backend computes that flag when the user is read, so it is already true when the new
 * subscription shows up in Subscriptions, but the v6 stream sends Users only with the provisioning update, 30 s to 2 min
 * later. Refetching the user first keeps the subscription refetch from reading the stale flag. A failed user refetch
 * still lets the subscription refetch run.
 */
const refetchUserThenSubscription = async (dispatch: ProtonDispatch<any>) => {
    await dispatch(userThunk({ cache: CacheType.None })).catch(noop);
    return dispatch(subscriptionThunk({ cache: CacheType.None }));
};

export const subscriptionLoop: CoreEventLoopV6Callback = ({ event, state, dispatch }) => {
    if (event.Subscriptions && selectSubscription(state)?.value) {
        return refetchUserThenSubscription(dispatch);
    }
};
