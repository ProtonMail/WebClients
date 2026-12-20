import { PLANS } from '@proton/payments/core/constants';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';

import { type LumoOffer, getBuyableLumoPlans, getLumoOffer } from './lumoOffer';
import type { LumoTier } from './lumoTier';

const ALL: LumoTierPlan[] = [PLANS.LUMO_BASIC, PLANS.LUMO, PLANS.LUMO_ULTRA];
const PLUS: LumoOffer = { kind: 'checkout', plan: PLANS.LUMO };
const ULTRA: LumoOffer = { kind: 'checkout', plan: PLANS.LUMO_ULTRA };
const NONE: LumoOffer = { kind: 'none' };
const ASK_ADMIN: LumoOffer = { kind: 'ask-admin' };

interface Row {
    tier: LumoTier;
    canBuyLumoSeat?: boolean;
    canAskAdminForSeat?: boolean;
    canPay?: boolean;
    /** From `getTierUpgrades`. */
    tierUpgrades: LumoTierPlan[];
}

const offerFor = (
    row: Row,
    { isLumoPlans2026, isNativeMobileApp }: { isLumoPlans2026: boolean; isNativeMobileApp: boolean }
) => {
    return getLumoOffer({
        tier: row.tier,
        canBuyLumoSeat: row.canBuyLumoSeat ?? false,
        canAskAdminForSeat: row.canAskAdminForSeat ?? false,
        canPay: row.canPay ?? true,
        buyablePlans: getBuyableLumoPlans({ isLumoPlans2026, isNativeMobileApp, tierUpgrades: row.tierUpgrades }),
    });
};

/** One case per user type (U1–U12): the offer with LumoPlans2026 on, with it off, and in the native mobile apps. */
const USER_ROWS: [id: string, row: Row, flagOn: LumoOffer, flagOff: LumoOffer, mobile: LumoOffer][] = [
    ['U1 free, can pay', { tier: 'free', canBuyLumoSeat: true, tierUpgrades: ALL }, PLUS, PLUS, PLUS],
    ['U2 free, delinquent', { tier: 'free', canPay: false, tierUpgrades: ALL }, NONE, NONE, NONE],
    ['U3 another plan, no Lumo', { tier: 'free', canBuyLumoSeat: true, tierUpgrades: [] }, PLUS, PLUS, PLUS],
    ['U4 Lumo add-on', { tier: 'plus', tierUpgrades: [] }, NONE, NONE, NONE],
    ['U5 Lumo Basic', { tier: 'basic', tierUpgrades: [PLANS.LUMO, PLANS.LUMO_ULTRA] }, PLUS, PLUS, PLUS],
    ['U6 Lumo Plus', { tier: 'plus', tierUpgrades: [PLANS.LUMO_ULTRA] }, ULTRA, NONE, NONE],
    ['U7 Lumo Ultra', { tier: 'ultra', tierUpgrades: [] }, NONE, NONE, NONE],
    ['U8 App Store Lumo Basic', { tier: 'basic', tierUpgrades: [] }, NONE, NONE, NONE],
    ['U9 Visionary', { tier: 'visionary', tierUpgrades: [] }, NONE, NONE, NONE],
    ['U10 business seat', { tier: 'business', tierUpgrades: [] }, NONE, NONE, NONE],
    ['U11 org admin without a seat', { tier: 'free', canBuyLumoSeat: true, tierUpgrades: ALL }, PLUS, PLUS, PLUS],
    [
        'U12 org member without a seat',
        { tier: 'free', canAskAdminForSeat: true, canPay: false, tierUpgrades: ALL },
        ASK_ADMIN,
        ASK_ADMIN,
        ASK_ADMIN,
    ],
];

describe('getLumoOffer', () => {
    it.each(USER_ROWS)('%s', (_, row, flagOn, flagOff, mobile) => {
        expect(offerFor(row, { isLumoPlans2026: true, isNativeMobileApp: false })).toEqual(flagOn);
        expect(offerFor(row, { isLumoPlans2026: false, isNativeMobileApp: false })).toEqual(flagOff);
        expect(offerFor(row, { isLumoPlans2026: true, isNativeMobileApp: true })).toEqual(mobile);
    });

    it('offers nothing to a Basic or Plus subscriber who can no longer pay', () => {
        const delinquentBasic: Row = { tier: 'basic', canPay: false, tierUpgrades: [PLANS.LUMO, PLANS.LUMO_ULTRA] };
        expect(offerFor(delinquentBasic, { isLumoPlans2026: true, isNativeMobileApp: false })).toEqual(NONE);
    });
});

describe('getBuyableLumoPlans', () => {
    it('keeps every plan with LumoPlans2026 on the web', () => {
        expect(getBuyableLumoPlans({ isLumoPlans2026: true, isNativeMobileApp: false, tierUpgrades: ALL })).toEqual(
            ALL
        );
    });

    it('keeps only Lumo Plus with LumoPlans2026 off', () => {
        expect(getBuyableLumoPlans({ isLumoPlans2026: false, isNativeMobileApp: false, tierUpgrades: ALL })).toEqual([
            PLANS.LUMO,
        ]);
    });

    it('drops Ultra in the native mobile apps', () => {
        expect(getBuyableLumoPlans({ isLumoPlans2026: true, isNativeMobileApp: true, tierUpgrades: ALL })).toEqual([
            PLANS.LUMO_BASIC,
            PLANS.LUMO,
        ]);
    });
});
