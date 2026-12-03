import { CYCLE, PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';
import { buildLumoSubscription } from '@proton/payments/testing/buildMultiSubscriptionContext';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';

import { getAccountPlanCardsLayout } from './lumoSubscription';

const current = (tier: LumoTierPlan, override: Partial<Subscription> = {}) => {
    return { tier, subscription: buildLumoSubscription(tier, override) };
};
const monthly = { Cycle: CYCLE.MONTHLY };
const yearly = { Cycle: CYCLE.YEARLY };

const cards = (tiles: LumoTierPlan[], { showsCurrentPlan = false, showsBusiness = false } = {}) => {
    return { type: 'cards', showsCurrentPlan, tiles, showsBusiness };
};

describe('getAccountPlanCardsLayout (Settings plan cards matrix)', () => {
    it('Free: Basic and Plus', () => {
        expect(getAccountPlanCardsLayout(undefined, [PLANS.LUMO_BASIC, PLANS.LUMO])).toEqual(
            cards([PLANS.LUMO_BASIC, PLANS.LUMO])
        );
    });

    it.each([
        ['monthly', monthly],
        ['yearly', yearly],
    ])('Basic billed %s: Plus and Ultra', (_, cycle) => {
        expect(getAccountPlanCardsLayout(current(PLANS.LUMO_BASIC, cycle), [PLANS.LUMO, PLANS.LUMO_ULTRA])).toEqual(
            cards([PLANS.LUMO, PLANS.LUMO_ULTRA])
        );
    });

    it('Plus billed monthly: Plus, to switch to yearly, then Ultra', () => {
        expect(getAccountPlanCardsLayout(current(PLANS.LUMO, monthly), [PLANS.LUMO_ULTRA])).toEqual(
            cards([PLANS.LUMO, PLANS.LUMO_ULTRA], { showsCurrentPlan: true })
        );
    });

    it('Plus billed yearly: Ultra alone', () => {
        expect(getAccountPlanCardsLayout(current(PLANS.LUMO, yearly), [PLANS.LUMO_ULTRA])).toEqual(
            cards([PLANS.LUMO_ULTRA])
        );
    });

    it('Ultra billed monthly: Ultra, to switch to yearly, then the business plans', () => {
        expect(getAccountPlanCardsLayout(current(PLANS.LUMO_ULTRA, monthly), [])).toEqual(
            cards([PLANS.LUMO_ULTRA], { showsCurrentPlan: true, showsBusiness: true })
        );
    });

    it('Ultra billed yearly: the business plans alone', () => {
        expect(getAccountPlanCardsLayout(current(PLANS.LUMO_ULTRA, yearly), [])).toEqual(
            cards([], { showsBusiness: true })
        );
    });

    it.each([
        ['bought on iOS', SubscriptionPlatform.iOS],
        ['bought on Android', SubscriptionPlatform.Android],
    ])('%s: the subscription alone, even with plans above it', (_, External) => {
        expect(getAccountPlanCardsLayout(current(PLANS.LUMO, { ...monthly, External }), [PLANS.LUMO_ULTRA])).toEqual({
            type: 'summary',
        });
    });

    it('a subscriber with nothing left to buy and no yearly switch: the subscription alone', () => {
        expect(getAccountPlanCardsLayout(current(PLANS.LUMO_BASIC, monthly), [])).toEqual({ type: 'summary' });
        expect(getAccountPlanCardsLayout(current(PLANS.LUMO, yearly), [])).toEqual({ type: 'summary' });
    });
});
