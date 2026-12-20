import { PLANS } from '@proton/payments/core/constants';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';

import type { LumoOffer } from './lumoOffer';
import { getLumoPlanOptions } from './lumoPlanOptions';

const ALL: LumoTierPlan[] = [PLANS.LUMO_BASIC, PLANS.LUMO, PLANS.LUMO_ULTRA];
const PLUS: LumoOffer = { kind: 'checkout', plan: PLANS.LUMO };
const base = { isLumoPlans2026: true, isLoading: false, offer: PLUS };

describe('getLumoPlanOptions', () => {
    it('shows a free user the free plan and every Lumo plan in the table, and Basic and Plus in Settings', () => {
        expect(getLumoPlanOptions({ ...base, tier: 'free', buyablePlans: ALL })).toEqual({
            isEnabled: true,
            isLoading: false,
            upgradeAction: 'plan-cards',
            currentPlan: 'free',
            planTable: ['free', PLANS.LUMO_BASIC, PLANS.LUMO, PLANS.LUMO_ULTRA],
            settingsCards: [PLANS.LUMO_BASIC, PLANS.LUMO],
            recommended: PLANS.LUMO,
        });
    });

    it('keeps the current plan in the table, and only the plans above it in Settings', () => {
        const basic = getLumoPlanOptions({ ...base, tier: 'basic', buyablePlans: [PLANS.LUMO, PLANS.LUMO_ULTRA] });
        expect(basic.planTable).toEqual([PLANS.LUMO_BASIC, PLANS.LUMO, PLANS.LUMO_ULTRA]);
        expect(basic.settingsCards).toEqual([PLANS.LUMO, PLANS.LUMO_ULTRA]);
        expect(basic.recommended).toBe(PLANS.LUMO);

        const plus = getLumoPlanOptions({
            ...base,
            offer: { kind: 'checkout', plan: PLANS.LUMO_ULTRA },
            tier: 'plus',
            buyablePlans: [PLANS.LUMO_ULTRA],
        });
        expect(plus.planTable).toEqual([PLANS.LUMO, PLANS.LUMO_ULTRA]);
        expect(plus.settingsCards).toEqual([PLANS.LUMO_ULTRA]);
        expect(plus.recommended).toBeUndefined();
    });

    it('offers nothing to Ultra subscribers', () => {
        const ultra = getLumoPlanOptions({ ...base, offer: { kind: 'none' }, tier: 'ultra', buyablePlans: [] });
        expect(ultra).toMatchObject({
            upgradeAction: 'none',
            currentPlan: PLANS.LUMO_ULTRA,
            planTable: [],
            settingsCards: [],
        });
    });

    it('keeps the Lumo Plus upsell for users on another plan, who can only add Lumo Plus as an add-on', () => {
        const mailPlus = getLumoPlanOptions({ ...base, tier: 'free', buyablePlans: [] });
        expect(mailPlus).toMatchObject({ upgradeAction: 'lumo-plus', planTable: [], settingsCards: [] });
    });

    it('shows "Got it" to subscribers with no tier left to buy, e.g. a Lumo add-on holder', () => {
        const addon = getLumoPlanOptions({ ...base, offer: { kind: 'none' }, tier: 'plus', buyablePlans: [] });
        expect(addon).toMatchObject({ upgradeAction: 'none', currentPlan: PLANS.LUMO, planTable: [] });
    });

    it('offers nothing with LumoPlans2026 off, keeping the upsells from before', () => {
        const off = getLumoPlanOptions({ ...base, isLumoPlans2026: false, tier: 'free', buyablePlans: ALL });
        expect(off).toMatchObject({ isEnabled: false, upgradeAction: 'lumo-plus', planTable: [], settingsCards: [] });
    });

    it('is loading until the plan and the plans to buy are known', () => {
        expect(getLumoPlanOptions({ ...base, tier: 'basic', buyablePlans: undefined })).toMatchObject({
            isLoading: true,
            upgradeAction: 'none',
            planTable: [],
        });
        expect(getLumoPlanOptions({ ...base, isLoading: true, tier: 'free', buyablePlans: ALL }).isLoading).toBe(true);
        expect(getLumoPlanOptions({ ...base, offer: undefined, tier: 'free', buyablePlans: ALL }).isLoading).toBe(true);
    });

    it('sends organization members without a seat to their admin', () => {
        const member = getLumoPlanOptions({ ...base, offer: { kind: 'ask-admin' }, tier: 'free', buyablePlans: ALL });
        expect(member).toMatchObject({ upgradeAction: 'admin', planTable: [], settingsCards: [] });
    });
});
