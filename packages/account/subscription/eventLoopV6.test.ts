import type { CoreEventV6Response } from '@proton/shared/lib/api/events';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import type { CoreEventLoopV6RequiredState } from '../coreEventLoop/interface';
import { userLoop } from '../user/eventLoopV6';
import { subscriptionLoop } from './eventLoopV6';
import { ALL_SUBSCRIPTIONS_URL, V4_SUBSCRIPTION_URL, USER_URL, setupSubscriptionStore } from './testing';

const secondSubscriptionCreated = {
    Subscriptions: [
        { ID: 'lumo-plus-id', Action: 1 },
        { ID: 'mail-plus-id', Action: 2 },
    ],
} as Partial<CoreEventV6Response>;

describe('subscriptionLoop', () => {
    const setup = () => {
        const harness = setupSubscriptionStore();

        const fire = (
            loop: typeof subscriptionLoop,
            event: Partial<CoreEventV6Response>,
            state = harness.store.getState()
        ) =>
            loop({
                event: event as CoreEventV6Response,
                state: state as unknown as CoreEventLoopV6RequiredState,
                dispatch: harness.store.dispatch,
                api: harness.api as unknown as Api,
            });

        return { ...harness, fire };
    };

    it('ignores an event that carries no subscription changes', () => {
        const { fire, api } = setup();

        expect(fire(subscriptionLoop, { Users: [{ ID: 'user-id', Action: 2 }] } as Partial<CoreEventV6Response>)).toBe(
            undefined
        );

        expect(api).not.toHaveBeenCalled();
    });

    it('shows the second subscription when the Users update comes in a later event', async () => {
        const { fire, buySecondSubscription, subscriptionIds, urlsCalled } = setup();
        buySecondSubscription();

        await fire(subscriptionLoop, secondSubscriptionCreated);

        expect(urlsCalled(USER_URL)).toHaveLength(1);
        expect(urlsCalled(ALL_SUBSCRIPTIONS_URL)).toHaveLength(1);
        expect(subscriptionIds()).toEqual(['mail-plus-id', 'lumo-plus-id']);
    });

    it('fetches the user once when the Users update comes in the same event', async () => {
        const { store, fire, buySecondSubscription, subscriptionIds, urlsCalled } = setup();
        buySecondSubscription();
        const event = {
            ...secondSubscriptionCreated,
            Users: [{ ID: 'user-id', Action: 2 }],
        } as Partial<CoreEventV6Response>;
        const state = store.getState();

        await Promise.all([fire(userLoop, event, state), fire(subscriptionLoop, event, state)]);

        expect(urlsCalled(USER_URL)).toHaveLength(1);
        expect(subscriptionIds()).toEqual(['mail-plus-id', 'lumo-plus-id']);
    });

    it('still refetches the subscription when the user refetch fails', async () => {
        const { fire, buySecondSubscription, failRequests, urlsCalled } = setup();
        buySecondSubscription();
        failRequests(USER_URL);

        await fire(subscriptionLoop, secondSubscriptionCreated);

        expect(urlsCalled(V4_SUBSCRIPTION_URL)).toHaveLength(1);
    });
});
