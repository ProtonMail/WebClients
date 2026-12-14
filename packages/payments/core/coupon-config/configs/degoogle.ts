import { COUPON_CODES, CYCLE } from '../../constants';
import type { CouponConfigMetadata } from '../interface';

export const degoogleMetadata: CouponConfigMetadata = {
    coupons: COUPON_CODES.DEGOOGLE,
    hidden: true,
    availableCycles: [CYCLE.MONTHLY],
    hideLumoAddonBanner: true,
    hideMeetAddonBanner: true,
};
