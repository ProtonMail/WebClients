import { CYCLE, PLANS } from '@proton/payments/core/constants';
import {
    buildLumoSubscription,
    buildMultiSubscriptionContext,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';

import { hasMailSubscriptionOnYearlyOrTwoYearCycle } from './hasMailSubscriptionOnYearlyOrTwoYearCycle';

const mailPlus = (Cycle: CYCLE) => buildSubscription(PLANS.MAIL, { ID: 'mail', Cycle });
const lumoPlus = (Cycle: CYCLE) => buildLumoSubscription(PLANS.LUMO, { ID: 'lumo', Cycle });

describe('hasMailSubscriptionOnYearlyOrTwoYearCycle', () => {
    it.each([
        { cycle: CYCLE.MONTHLY, expected: false },
        { cycle: CYCLE.YEARLY, expected: true },
        { cycle: CYCLE.TWO_YEARS, expected: true },
    ] as const)('Mail Plus on cycle $cycle gives $expected', ({ cycle, expected }) => {
        expect(hasMailSubscriptionOnYearlyOrTwoYearCycle(buildMultiSubscriptionContext([mailPlus(cycle)]))).toBe(
            expected
        );
    });

    it('counts Unlimited, which includes Mail', () => {
        expect(
            hasMailSubscriptionOnYearlyOrTwoYearCycle(
                buildMultiSubscriptionContext([buildSubscription(PLANS.BUNDLE, { Cycle: CYCLE.YEARLY })])
            )
        ).toBe(true);
    });

    it('reads the Mail Plus subscription when it comes after Lumo Plus', () => {
        expect(
            hasMailSubscriptionOnYearlyOrTwoYearCycle(
                buildMultiSubscriptionContext([lumoPlus(CYCLE.MONTHLY), mailPlus(CYCLE.YEARLY)])
            )
        ).toBe(true);
    });

    it('ignores a yearly Lumo Plus next to a monthly Mail Plus', () => {
        expect(
            hasMailSubscriptionOnYearlyOrTwoYearCycle(
                buildMultiSubscriptionContext([lumoPlus(CYCLE.YEARLY), mailPlus(CYCLE.MONTHLY)])
            )
        ).toBe(false);
    });

    it('checks every subscription when the entitlement catalog failed to load', () => {
        const context = buildMultiSubscriptionContext([lumoPlus(CYCLE.YEARLY), mailPlus(CYCLE.MONTHLY)]);

        expect(hasMailSubscriptionOnYearlyOrTwoYearCycle({ ...context, entitlementCatalog: undefined })).toBe(true);
    });

    it('is false without a catalog when every subscription is monthly', () => {
        const context = buildMultiSubscriptionContext([lumoPlus(CYCLE.MONTHLY), mailPlus(CYCLE.MONTHLY)]);

        expect(hasMailSubscriptionOnYearlyOrTwoYearCycle({ ...context, entitlementCatalog: undefined })).toBe(false);
    });

    it('is false without subscriptions', () => {
        expect(hasMailSubscriptionOnYearlyOrTwoYearCycle(buildMultiSubscriptionContext([]))).toBe(false);
    });
});
