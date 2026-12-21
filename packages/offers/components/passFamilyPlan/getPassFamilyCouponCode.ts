import { COUPON_CODES } from '@proton/payments/core/constants';
import { hasPassLaunchOffer } from '@proton/payments/core/subscription/helpers';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import type { UserModel } from '@proton/shared/lib/interfaces/User';

export const getPassFamilyCouponCode = (user: Pick<UserModel, 'isFree'>, subscriptions: Subscription[]) => {
    const isPassLaunch = subscriptions.some(hasPassLaunchOffer);

    return !user.isFree && isPassLaunch ? COUPON_CODES.PASSEARLYSUPPORTER : COUPON_CODES.PASSFAMILYLAUNCH;
};
