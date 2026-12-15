import { FREE_SUBSCRIPTION, PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { toSubscriptionList } from '@proton/payments/core/subscription/multi-subscription-context';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { getTestStore } from '@proton/redux-utilities/testing/getTestStore';
import { USER_ROLES } from '@proton/shared/lib/constants';
import type { UserModel } from '@proton/shared/lib/interfaces/User';

import { getModelState } from '../testing/getModelState';
import { userReducer } from '../user';
import { type SubscriptionState, selectSubscription, subscriptionReducer } from './index';

export const USER_URL = 'core/v4/users';
export const V4_SUBSCRIPTION_URL = 'payments/v4/subscription';
export const ALL_SUBSCRIPTIONS_URL = 'payments/v5/subscription?no-redirect=1';

const mailPlusUser = {
    ID: 'user-id',
    Role: USER_ROLES.ADMIN_ROLE,
    Subscribed: 1,
    HasMultipleSubscriptions: false,
} as UserModel;

const freeUser = {
    ID: 'user-id',
    Role: USER_ROLES.FREE_ROLE,
    Subscribed: 0,
    HasMultipleSubscriptions: false,
} as UserModel;

const mailPlus = buildSubscription(PLANS.MAIL, { ID: 'mail-plus-id' });
const lumoPlus = buildSubscription(PLANS.LUMO, { ID: 'lumo-plus-id' });

const asSubscriptionListItem = (subscription: Subscription, planName: PLANS) => ({ ...subscription, Name: planName });

const asSubscriptionState = (value: Subscription, type: 'free' | 'loaded'): SubscriptionState['subscription'] => {
    const modelState = getModelState(value);
    return { ...modelState, meta: { ...modelState.meta, type: type === 'free' ? 0 : 1 } };
};

const initialStates = {
    free: { user: freeUser, subscription: asSubscriptionState(FREE_SUBSCRIPTION as unknown as Subscription, 'free') },
    mailPlus: { user: mailPlusUser, subscription: asSubscriptionState(mailPlus, 'loaded') },
};

export const setupSubscriptionStore = (startAs: keyof typeof initialStates = 'mailPlus') => {
    let serverUser = initialStates[startAs].user;
    let serverSubscriptions = [asSubscriptionListItem(mailPlus, PLANS.MAIL)];
    let failingUrls: string[] = [];

    const api = vi.fn().mockImplementation(({ url }: { url: string }) => {
        if (failingUrls.includes(url)) {
            return Promise.reject(new Error(`failing url ${url}`));
        }
        if (url === USER_URL) {
            return Promise.resolve({ User: serverUser });
        }
        if (url === V4_SUBSCRIPTION_URL) {
            return Promise.resolve({ Subscription: mailPlus, UpcomingSubscription: null });
        }
        if (url === ALL_SUBSCRIPTIONS_URL) {
            return Promise.resolve({ Subscriptions: serverSubscriptions, UpcomingSubscriptions: [] });
        }
        return Promise.reject(new Error(`unexpected url ${url}`));
    });

    const { store, startListening } = getTestStore({
        reducer: { ...userReducer, ...subscriptionReducer },
        preloadedState: {
            user: getModelState(initialStates[startAs].user),
            subscription: initialStates[startAs].subscription,
        },
        extraThunkArguments: { api } as unknown as ProtonThunkArguments,
    });

    return {
        store,
        startListening,
        api,
        mailPlusInEvent: mailPlus,
        buyMailPlus: () => {
            serverUser = mailPlusUser;
        },
        buySecondSubscription: () => {
            serverUser = { ...serverUser, Subscribed: 65, HasMultipleSubscriptions: true };
            serverSubscriptions = [...serverSubscriptions, asSubscriptionListItem(lumoPlus, PLANS.LUMO)];
        },
        serverUser: () => serverUser,
        failRequests: (...urls: string[]) => {
            failingUrls = urls;
        },
        subscriptionIds: () => toSubscriptionList(selectSubscription(store.getState()).value).map(({ ID }) => ID),
        urlsCalled: (url: string) => api.mock.calls.map(([request]) => request.url).filter((called) => called === url),
    };
};
