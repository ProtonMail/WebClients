import { renderHook } from '@testing-library/react';
import type { Mock } from 'vitest';

import { useSubscriptionModalRaw } from '@proton/payments-hooks/subscription/subscriptionModalContext';
import { CYCLE, PLANS } from '@proton/payments/core/constants';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import { LUMO_UPSELL_PATHS } from '@proton/shared/lib/constants';

import { useLumoPlan } from '../hooks/useLumoPlan';
import { sendSubscriptionModalInitializedEvent } from '../util/telemetry';
import useLumoPlusUpsellButtonConfig from './useLumoPlusUpsellButtonConfig';

vi.mock('@proton/app-context/useConfig', () => ({
    useConfig: () => ({ APP_NAME: 'proton-lumo' }),
}));
vi.mock('@proton/payments-hooks/subscription/subscriptionModalContext', () => ({
    useSubscriptionModalRaw: vi.fn(),
}));
vi.mock('../hooks/useLumoPlan', () => ({
    useLumoPlan: vi.fn(),
}));
vi.mock('../providers/IsGuestProvider', () => ({
    useIsGuest: () => false,
}));
vi.mock('@proton/lumo-plans/useLumoPlanOptions', () => ({
    useLumoPlanOptions: () => ({ upgradePlanName: undefined }),
}));
vi.mock('./providers/LumoUpsellModalProvider', () => ({
    openLumoUpsellModal: vi.fn(),
    useLumoUpsellModal: () => ({ hasBlackFridayOffer: false, hasBlackFridayFreeOffer: false, loadingOffer: false }),
}));
vi.mock('../util/telemetry', () => ({
    sendSubscriptionModalInitializedEvent: vi.fn(),
    sendSubscriptionModalSubscribedEvent: vi.fn(),
}));

const openSubscriptionModal = vi.fn();

const mockLumoPlan = ({ b2c = false, b2b = false }) => {
    (useLumoPlan as Mock).mockReturnValue({
        canShowLumoUpsellFree: false,
        canShowLumoUpsellB2C: b2c,
        canShowLumoUpsellB2B: b2b,
    });
};

describe('useLumoPlusUpsellButtonConfig', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        (useSubscriptionModalRaw as Mock).mockReturnValue(openSubscriptionModal);
    });

    it('opens the Lumo Plus checkout in the app for a paid single-user plan, instead of linking to the add-on', () => {
        mockLumoPlan({ b2c: true });
        const { result } = renderHook(() => useLumoPlusUpsellButtonConfig(LUMO_UPSELL_PATHS.CHAT_HISTORY));

        expect(result.current?.path).toBeUndefined();
        result.current?.onUpgrade?.();

        const upsellRef = 'upsell_lumo-button-chat-history';
        expect(openSubscriptionModal).toHaveBeenCalledTimes(1);
        expect(openSubscriptionModal).toHaveBeenCalledWith({
            step: SUBSCRIPTION_STEPS.CHECKOUT,
            plan: PLANS.LUMO,
            disablePlanSelection: true,
            maximumCycle: CYCLE.YEARLY,
            upsellRef,
            onSubscribed: expect.any(Function),
        });
        expect(sendSubscriptionModalInitializedEvent).toHaveBeenCalledWith(upsellRef);
    });

    it('keeps the Lumo seat link for an organization', () => {
        mockLumoPlan({ b2b: true });
        const { result } = renderHook(() => useLumoPlusUpsellButtonConfig(LUMO_UPSELL_PATHS.CHAT_HISTORY));

        expect(result.current?.path).toBe('/checkout?totalLumo=1');
        expect(result.current?.onUpgrade).toBeUndefined();
        expect(openSubscriptionModal).not.toHaveBeenCalled();
    });
});
