import { act, render } from '@testing-library/react';

import { CYCLE, PLANS } from '@proton/payments/core/constants';
import { buildLumoSubscription } from '@proton/payments/testing/buildMultiSubscriptionContext';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';

import { useLumoPlanOptions } from '../useLumoPlanOptions';
import { useLumoPlanPurchase } from '../useLumoPlanPurchase';
import LumoPlanOptionsModal from './LumoPlanOptionsModal';
import { PlanTiersModal } from './PlanTiersModal';

vi.mock('./PlanTiersModal', () => ({ PlanTiersModal: vi.fn(() => null) }));
vi.mock('../useLumoPlanOptions', () => ({ useLumoPlanOptions: vi.fn() }));
vi.mock('../useLumoPlanPurchase', () => ({ useLumoPlanPurchase: vi.fn() }));

it('uses the selected cycle for card availability, pricing and checkout', () => {
    const tier = PLANS.LUMO;
    const plan = { Title: 'Lumo Plus', Currency: 'USD', Pricing: { [CYCLE.YEARLY]: 23988 } } as Plan;
    const onClose = vi.fn();
    const onFirstPurchase = vi.fn();
    const openCheckout = vi.fn<ReturnType<typeof useLumoPlanPurchase>['openCheckout']>();
    vi.mocked(useLumoPlanOptions).mockReturnValue({
        isEnabled: true,
        isLoading: false,
        upgradeAction: 'plan-cards',
        isWebPurchaseEnabled: true,
        showPlanCards: true,
        currentPlan: 'free',
        planTable: ['free', tier],
        settingsCards: [tier],
        recommended: tier,
    });
    vi.mocked(useLumoPlanPurchase).mockReturnValue({
        current: undefined,
        currency: 'USD',
        cycle: CYCLE.MONTHLY,
        upgrades: [tier],
        isLoading: false,
        hasError: false,
        retry: vi.fn(),
        checkoutLoading: false,
        getPlan: () => plan,
        canBuy: (requestedTier, cycle) => requestedTier === tier && cycle === CYCLE.YEARLY,
        getUpgradeCycle: () => CYCLE.YEARLY,
        openCheckout,
    });

    render(
        <LumoPlanOptionsModal modalProps={{ open: true, onClose, onExit: vi.fn() }} onFirstPurchase={onFirstPurchase} />
    );
    const getPicker = () => vi.mocked(PlanTiersModal).mock.lastCall![0];
    expect(getPicker().cards[0]).toMatchObject({ variant: 'current', price: { amount: 0 } });
    expect(getPicker().cards[1]).toMatchObject({ title: 'Lumo Plus', selectable: false, action: { disabled: true } });

    act(() => getPicker().onCycleChange(CYCLE.YEARLY));
    const yearlyCard = getPicker().cards[1];
    expect(yearlyCard).toMatchObject({
        selectable: true,
        price: { amount: 23988, cycle: CYCLE.YEARLY },
        action: { disabled: false },
    });

    yearlyCard.action?.onClick?.();
    expect(openCheckout).toHaveBeenCalledExactlyOnceWith(tier, CYCLE.YEARLY, {
        feature: undefined,
        onSubscribed: expect.any(Function),
        onFirstPurchase,
    });
    openCheckout.mock.lastCall?.[2]?.onSubscribed?.(tier);
    expect(onClose).toHaveBeenCalledOnce();
});

it('offers a monthly subscriber the switch to yearly on their own plan, from the yearly prices', () => {
    const tier = PLANS.LUMO;
    const plan = {
        Title: 'Lumo Plus',
        Currency: 'EUR',
        Pricing: { [CYCLE.MONTHLY]: 1299, [CYCLE.YEARLY]: 11988 },
    } as Plan;
    const openCheckout = vi.fn<ReturnType<typeof useLumoPlanPurchase>['openCheckout']>();
    vi.mocked(useLumoPlanOptions).mockReturnValue({
        isEnabled: true,
        isLoading: false,
        upgradeAction: 'plan-cards',
        isWebPurchaseEnabled: true,
        showPlanCards: true,
        currentPlan: tier,
        planTable: [tier, PLANS.LUMO_ULTRA],
        settingsCards: [PLANS.LUMO_ULTRA],
        recommended: undefined,
    });
    vi.mocked(useLumoPlanPurchase).mockReturnValue({
        current: { tier, subscription: buildLumoSubscription(tier, { Cycle: CYCLE.MONTHLY }) },
        currency: 'EUR',
        cycle: CYCLE.MONTHLY,
        upgrades: [PLANS.LUMO_ULTRA],
        isLoading: false,
        hasError: false,
        retry: vi.fn(),
        checkoutLoading: false,
        getPlan: () => plan,
        canBuy: () => true,
        getUpgradeCycle: () => CYCLE.YEARLY,
        openCheckout,
    });

    render(
        <LumoPlanOptionsModal
            modalProps={{ open: true, onClose: vi.fn(), onExit: vi.fn() }}
            onFirstPurchase={vi.fn()}
        />
    );
    const getPicker = () => vi.mocked(PlanTiersModal).mock.lastCall![0];
    expect(getPicker().cards[0]).toMatchObject({ variant: 'current', action: undefined });

    act(() => getPicker().onCycleChange(CYCLE.YEARLY));
    const currentCard = getPicker().cards[0];
    expect(currentCard).toMatchObject({ variant: 'current', action: { label: 'Switch to yearly', primary: true } });

    currentCard.action?.onClick?.();
    expect(openCheckout).toHaveBeenCalledExactlyOnceWith(tier, CYCLE.YEARLY, expect.any(Object));
});
