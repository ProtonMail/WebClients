import { COUPON_CODES, CYCLE, PLANS } from '@proton/payments/core/constants';
import { PASS_LAUNCH_OFFER } from '@proton/payments/core/subscription/helpers';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildLumoSubscription } from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';

import { getPassFamilyCouponCode } from './getPassFamilyCouponCode';

const withPassLaunchOffer = (subscription: Subscription): Subscription => ({
    ...subscription,
    Plans: subscription.Plans.map((plan) => ({ ...plan, Offer: PASS_LAUNCH_OFFER })),
});

const passLaunchSubscriber = withPassLaunchOffer(buildSubscription(PLANS.PASS, { ID: 'pass', Cycle: CYCLE.YEARLY }));
const passPlus = buildSubscription(PLANS.PASS, { ID: 'pass', Cycle: CYCLE.YEARLY });
const lumoPlus = buildLumoSubscription(PLANS.LUMO, { ID: 'lumo', Cycle: CYCLE.YEARLY });

describe('getPassFamilyCouponCode', () => {
    it('gives the early supporter coupon to a Pass launch subscriber', () => {
        expect(getPassFamilyCouponCode({ isFree: false }, [passLaunchSubscriber])).toBe(
            COUPON_CODES.PASSEARLYSUPPORTER
        );
    });

    it('gives the early supporter coupon when the Pass launch subscription comes after Lumo Plus', () => {
        expect(getPassFamilyCouponCode({ isFree: false }, [lumoPlus, passLaunchSubscriber])).toBe(
            COUPON_CODES.PASSEARLYSUPPORTER
        );
    });

    it('gives the launch coupon to a Pass Plus subscriber without the launch offer', () => {
        expect(getPassFamilyCouponCode({ isFree: false }, [lumoPlus, passPlus])).toBe(COUPON_CODES.PASSFAMILYLAUNCH);
    });

    it('gives the launch coupon to a free user', () => {
        expect(getPassFamilyCouponCode({ isFree: true }, [])).toBe(COUPON_CODES.PASSFAMILYLAUNCH);
    });
});
