import type { CouponConfig } from '@proton/payments-hooks/ui/coupon-config/interface';
import { degoogleMetadata } from '@proton/payments/core/coupon-config/configs/degoogle';

export const degoogleConfig: CouponConfig = {
    ...degoogleMetadata,
};
