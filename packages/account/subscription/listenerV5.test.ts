import { serverEvent } from '../eventLoop';
import { subscriptionListener } from './listenerV5';
import { ALL_SUBSCRIPTIONS_URL, V4_SUBSCRIPTION_URL, setupSubscriptionStore } from './testing';

const flushAsyncWork = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('subscriptionListener', () => {
    const setup = () => {
        const harness = setupSubscriptionStore();
        subscriptionListener(harness.startListening as any);
        return harness;
    };

    it('ignores an event that carries no subscription', async () => {
        const { store, api } = setup();

        store.dispatch(serverEvent({ More: 0 } as any));
        await flushAsyncWork();

        expect(api).not.toHaveBeenCalled();
    });

    it('shows Mail Plus after a free user buys it', async () => {
        const harness = setupSubscriptionStore('free');
        subscriptionListener(harness.startListening as any);
        harness.buyMailPlus();

        harness.store.dispatch(
            serverEvent({ User: harness.serverUser(), Subscription: harness.mailPlusInEvent } as any)
        );
        await flushAsyncWork();
        await flushAsyncWork();

        expect(harness.urlsCalled(ALL_SUBSCRIPTIONS_URL)).toHaveLength(0);
        expect(harness.subscriptionIds()).toEqual(['mail-plus-id']);
    });

    it('shows both subscriptions after an event that carries only Mail Plus', async () => {
        const { store, buySecondSubscription, mailPlusInEvent, serverUser, subscriptionIds, urlsCalled } = setup();
        buySecondSubscription();

        store.dispatch(serverEvent({ User: serverUser(), Subscription: mailPlusInEvent } as any));
        await flushAsyncWork();
        await flushAsyncWork();

        expect(urlsCalled(V4_SUBSCRIPTION_URL)).toHaveLength(1);
        expect(urlsCalled(ALL_SUBSCRIPTIONS_URL)).toHaveLength(1);
        expect(subscriptionIds()).toEqual(['mail-plus-id', 'lumo-plus-id']);
    });
});
