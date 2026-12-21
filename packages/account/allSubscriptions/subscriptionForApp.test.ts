import { PLANS } from '@proton/payments/core/constants';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildEntitlementCatalog } from '@proton/payments/testing/buildEntitlementCatalog';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { getTestStore } from '@proton/redux-utilities/testing/getTestStore';
import { APPS, USER_ROLES } from '@proton/shared/lib/constants';
import type { UserModel } from '@proton/shared/lib/interfaces/User';

import { entitlementCatalogReducer } from '../entitlementCatalog';
import { type SubscriptionState, subscriptionReducer } from '../subscription';
import { getModelState } from '../testing/getModelState';
import { userReducer } from '../user';
import { subscriptionForAppThunk } from './subscriptionForApp';

const paidAdmin = { Role: USER_ROLES.ADMIN_ROLE, Subscribed: 1 } as UserModel;
const freeUser = { Role: USER_ROLES.FREE_ROLE, Subscribed: 0 } as UserModel;

const catalog = buildEntitlementCatalog({
    [PLANS.MAIL]: [EntitlementName.FlagsInbox],
    [PLANS.LUMO]: [EntitlementName.FlagsLumo],
});

const getSubscriptionState = (value: Subscription | undefined): SubscriptionState['subscription'] => {
    const modelState = getModelState(value);
    return { ...modelState, meta: { ...modelState.meta, type: 1 } };
};

describe('subscriptionForAppThunk', () => {
    const apiMock = vi.fn();

    beforeEach(() => {
        apiMock.mockReset();
    });

    const setup = (user: UserModel, subscription: Subscription | undefined) =>
        getTestStore({
            reducer: { ...userReducer, ...subscriptionReducer, ...entitlementCatalogReducer },
            preloadedState: {
                user: getModelState(user),
                subscription: getSubscriptionState(subscription),
            },
            extraThunkArguments: { api: apiMock } as unknown as ProtonThunkArguments,
        });

    const lumo = buildSubscription(PLANS.LUMO);
    const mail = buildSubscription(PLANS.MAIL, { SecondarySubscriptions: [lumo] });
    const listedMail = { ...mail, SecondarySubscriptions: undefined };
    const listedLumo = { ...lumo, SecondarySubscriptions: undefined };

    it.each([
        [APPS.PROTONMAIL, listedMail],
        [APPS.PROTONLUMO, listedLumo],
    ] as const)('should pick the subscription covering %s and list both', async (app, expected) => {
        const { store } = setup(paidAdmin, mail);
        apiMock.mockResolvedValue(catalog);

        const result = await store.dispatch(subscriptionForAppThunk(app));

        expect(result).toEqual({ subscriptionForApp: expected, allSubscriptions: [listedMail, listedLumo] });
    });

    it('should return no subscription and skip the catalog request for a free user', async () => {
        const { store } = setup(freeUser, undefined);

        const result = await store.dispatch(subscriptionForAppThunk(APPS.PROTONMAIL));

        expect(result).toEqual({ subscriptionForApp: undefined, allSubscriptions: [] });
        expect(apiMock).not.toHaveBeenCalled();
    });
});
