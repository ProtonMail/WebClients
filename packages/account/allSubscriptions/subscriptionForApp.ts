import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import type { Subscription } from '@proton/payments/core/subscription/interface';
import { getSubscriptionForApp } from '@proton/payments/core/subscription/subscription-for-app';
import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import type { APP_NAMES } from '@proton/shared/lib/constants';

import { isEntitlementCatalogNeededFor } from '../entitlementCatalog/helpers';
import { type EntitlementCatalogState, entitlementCatalogThunk } from '../entitlementCatalog/index';
import type { SubscriptionState } from '../subscription';
import { allSubscriptionsThunk } from './index';

export interface SubscriptionForApp {
    subscriptionForApp: Subscription | undefined;
    allSubscriptions: Subscription[];
}

export const subscriptionForAppThunk = (
    app: APP_NAMES
): ThunkAction<
    Promise<SubscriptionForApp>,
    SubscriptionState & EntitlementCatalogState,
    ProtonThunkArguments,
    UnknownAction
> => {
    return async (dispatch) => {
        const allSubscriptions = await dispatch(allSubscriptionsThunk());
        const entitlementCatalog = isEntitlementCatalogNeededFor(allSubscriptions)
            ? await dispatch(entitlementCatalogThunk())
            : undefined;

        return {
            subscriptionForApp: getSubscriptionForApp(allSubscriptions, entitlementCatalog, app),
            allSubscriptions,
        };
    };
};
