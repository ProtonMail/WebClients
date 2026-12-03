import { renderHook } from '@testing-library/react';

import { useFlag } from '@proton/unleash/useFlag';

import { useGetIsOffersEnabled, useSubscriptionSearchParams } from './useSubscriptionSearchParams';

const unleashClient = {
    ready: true,
    failure: undefined as Error | undefined,
    offersEnabled: true,
    listeners: {} as Record<string, (error?: Error) => void>,
    isReady: () => unleashClient.ready,
    getError: () => unleashClient.failure,
    once: (event: string, listener: (error?: Error) => void) => {
        unleashClient.listeners[event] = listener;
    },
    isEnabled: (flag: string) => flag === 'PaymentsOffers' && unleashClient.ready && unleashClient.offersEnabled,
    loadFlags: () => {
        unleashClient.ready = true;
        unleashClient.listeners.ready?.();
    },
};

vi.mock('@unleash/proxy-client-react', () => ({ useUnleashClient: () => unleashClient }));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: vi.fn(),
}));

const renderParams = (search: string) => renderHook(() => useSubscriptionSearchParams(search)).result.current;

describe('useSubscriptionSearchParams', () => {
    beforeEach(() => {
        vi.mocked(useFlag).mockImplementation((flag) => flag === 'PaymentsOffers');
    });

    it('returns the offer and the coupon when PaymentsOffers is on', () => {
        const params = renderParams('?plan=bundle2022&offer=%20demo%20&coupon=SAVE');

        expect(params.offer).toBe('demo');
        expect(params.coupon).toBe('SAVE');
        expect(params.plan).toBe('bundle2022');
    });

    it('keeps the coupon when PaymentsOffers is on and the URL has no offer', () => {
        const params = renderParams('?coupon=SAVE');

        expect(params.offer).toBeUndefined();
        expect(params.coupon).toBe('SAVE');
    });

    it('keeps the coupon when the offer is blank', () => {
        const params = renderParams('?offer=%20&coupon=SAVE');

        expect(params.offer).toBeUndefined();
        expect(params.coupon).toBe('SAVE');
    });

    it('ignores the offer and keeps the coupon when PaymentsOffers is off', () => {
        vi.mocked(useFlag).mockReturnValue(false);

        const params = renderParams('?offer=demo&coupon=SAVE');

        expect(params.offer).toBeUndefined();
        expect(params.coupon).toBe('SAVE');
    });
});

describe('useGetIsOffersEnabled', () => {
    const getIsOffersEnabled = () => renderHook(() => useGetIsOffersEnabled()).result.current();

    beforeEach(() => {
        Object.assign(unleashClient, { ready: true, failure: undefined, offersEnabled: true, listeners: {} });
    });

    it('waits for the flags before answering', async () => {
        unleashClient.ready = false;
        let resolved = false;

        const isOffersEnabled = getIsOffersEnabled().then((result) => {
            resolved = true;
            return result;
        });
        await Promise.resolve();
        expect(resolved).toBe(false);

        unleashClient.loadFlags();

        expect(await isOffersEnabled).toBe(true);
    });

    it('keeps waiting for flags that take a few seconds, as on a first visit', async () => {
        vi.useFakeTimers();
        unleashClient.ready = false;

        const isOffersEnabled = getIsOffersEnabled();
        await vi.advanceTimersByTimeAsync(3000);
        unleashClient.loadFlags();

        expect(await isOffersEnabled).toBe(true);
        vi.useRealTimers();
    });

    it('answers false when PaymentsOffers is off', async () => {
        unleashClient.offersEnabled = false;

        expect(await getIsOffersEnabled()).toBe(false);
    });

    it('answers false when the flags fail to load', async () => {
        unleashClient.ready = false;
        unleashClient.failure = new Error('unleash down');

        expect(await getIsOffersEnabled()).toBe(false);
    });
});
