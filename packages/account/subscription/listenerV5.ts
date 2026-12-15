import type { SharedStartListening } from '@proton/redux-shared-store-types/interface';
import { CacheType } from '@proton/redux-utilities/interface';

import { serverEvent } from '../eventLoop';
import { type SubscriptionState, selectSubscription, subscriptionThunk } from './index';

export const subscriptionListener = <T extends SubscriptionState>(startListening: SharedStartListening<T>) => {
    startListening({
        actionCreator: serverEvent,
        effect: async (action, { dispatch, getState }) => {
            if (action.payload.Subscription && selectSubscription(getState())?.value) {
                await dispatch(subscriptionThunk({ cache: CacheType.None }));
            }
        },
    });
};
