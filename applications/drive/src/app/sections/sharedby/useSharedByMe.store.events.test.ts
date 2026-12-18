import type { Mock } from 'vitest';

import { getBusDriver } from '@proton/drive/modules/busDriver';

import { subscribeToSharedByMeEvents } from './subscribeToSharedByMeEvents';
import { useSharedByMeStore } from './useSharedByMe.store';

vi.mock('@proton/drive/modules/busDriver', () => ({ getBusDriver: vi.fn() }));
vi.mock('./subscribeToSharedByMeEvents', () => ({ subscribeToSharedByMeEvents: vi.fn() }));

const mockBusDriver = {
    subscribeSdkEventsMyUpdates: vi.fn(),
    unsubscribeSdkEventsMyUpdates: vi.fn(),
    subscribePhotosEventsMyUpdates: vi.fn(),
    unsubscribePhotosEventsMyUpdates: vi.fn(),
};
const mockSubscribeToSharedByMeEvents = vi.mocked(subscribeToSharedByMeEvents);

describe('useSharedByMeStore events', () => {
    let stopListeners: Mock<() => void>;

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(getBusDriver).mockReturnValue(mockBusDriver as unknown as ReturnType<typeof getBusDriver>);
        stopListeners = vi.fn();
        mockSubscribeToSharedByMeEvents.mockReturnValue(stopListeners);
        useSharedByMeStore.setState({ eventSubscription: null, activeContexts: new Set() });
    });

    describe('subscribeToEvents', () => {
        it('polls My files and the Photos scope for the context', async () => {
            await useSharedByMeStore.getState().subscribeToEvents('sharedLinksContainer');

            expect(mockBusDriver.subscribeSdkEventsMyUpdates).toHaveBeenCalledWith('sharedLinksContainer');
            expect(mockBusDriver.subscribePhotosEventsMyUpdates).toHaveBeenCalledWith('sharedLinksContainer');
        });

        it('adds the context and starts the Shared by me listeners', async () => {
            await useSharedByMeStore.getState().subscribeToEvents('sharedLinksContainer');

            expect(useSharedByMeStore.getState().activeContexts).toEqual(new Set(['sharedLinksContainer']));
            expect(mockSubscribeToSharedByMeEvents).toHaveBeenCalledTimes(1);
        });
    });

    describe('unsubscribeToEvents', () => {
        it('stops polling My files and the Photos scope for the context and removes it', async () => {
            await useSharedByMeStore.getState().subscribeToEvents('sharedLinksContainer');
            await useSharedByMeStore.getState().unsubscribeToEvents('sharedLinksContainer');

            expect(mockBusDriver.unsubscribeSdkEventsMyUpdates).toHaveBeenCalledWith('sharedLinksContainer');
            expect(mockBusDriver.unsubscribePhotosEventsMyUpdates).toHaveBeenCalledWith('sharedLinksContainer');
            expect(useSharedByMeStore.getState().activeContexts.size).toBe(0);
        });

        it('stops the listeners when the last context leaves', async () => {
            await useSharedByMeStore.getState().subscribeToEvents('sharedLinksContainer');
            await useSharedByMeStore.getState().unsubscribeToEvents('sharedLinksContainer');

            expect(stopListeners).toHaveBeenCalledTimes(1);
            expect(useSharedByMeStore.getState().eventSubscription).toBeNull();
        });
    });

    describe('when a context leaves and comes back before leaving finishes', () => {
        it('keeps the context active with the listeners running', async () => {
            await useSharedByMeStore.getState().subscribeToEvents('sharedLinksContainer');
            const photosUnsubscribed = Promise.withResolvers<void>();
            mockBusDriver.unsubscribePhotosEventsMyUpdates.mockReturnValueOnce(photosUnsubscribed.promise);

            const leaving = useSharedByMeStore.getState().unsubscribeToEvents('sharedLinksContainer');
            const coming = useSharedByMeStore.getState().subscribeToEvents('sharedLinksContainer');
            photosUnsubscribed.resolve();
            await Promise.all([leaving, coming]);

            const { activeContexts, eventSubscription } = useSharedByMeStore.getState();
            expect(activeContexts).toEqual(new Set(['sharedLinksContainer']));
            expect(eventSubscription).not.toBeNull();
            const started = mockSubscribeToSharedByMeEvents.mock.calls.length;
            const stopped = stopListeners.mock.calls.length;
            expect(started - stopped).toBe(1);
        });
    });

    describe('with several contexts', () => {
        it('starts the listeners once', async () => {
            await useSharedByMeStore.getState().subscribeToEvents('first');
            await useSharedByMeStore.getState().subscribeToEvents('second');

            expect(mockSubscribeToSharedByMeEvents).toHaveBeenCalledTimes(1);
        });

        it('starts the listeners once when the contexts subscribe at the same time', async () => {
            await Promise.all([
                useSharedByMeStore.getState().subscribeToEvents('first'),
                useSharedByMeStore.getState().subscribeToEvents('second'),
            ]);

            expect(mockSubscribeToSharedByMeEvents).toHaveBeenCalledTimes(1);
        });

        it('polls the Photos scope for each context', async () => {
            await useSharedByMeStore.getState().subscribeToEvents('first');
            await useSharedByMeStore.getState().subscribeToEvents('second');
            await useSharedByMeStore.getState().unsubscribeToEvents('first');

            expect(mockBusDriver.subscribePhotosEventsMyUpdates).toHaveBeenCalledWith('first');
            expect(mockBusDriver.subscribePhotosEventsMyUpdates).toHaveBeenCalledWith('second');
            expect(mockBusDriver.unsubscribePhotosEventsMyUpdates).toHaveBeenCalledTimes(1);
            expect(mockBusDriver.unsubscribePhotosEventsMyUpdates).toHaveBeenCalledWith('first');
        });

        it('keeps the listeners until the last context leaves, then stops them', async () => {
            await useSharedByMeStore.getState().subscribeToEvents('first');
            await useSharedByMeStore.getState().subscribeToEvents('second');
            await useSharedByMeStore.getState().unsubscribeToEvents('first');

            expect(stopListeners).not.toHaveBeenCalled();

            await useSharedByMeStore.getState().unsubscribeToEvents('second');

            expect(stopListeners).toHaveBeenCalledTimes(1);
            expect(useSharedByMeStore.getState().eventSubscription).toBeNull();
        });
    });
});
