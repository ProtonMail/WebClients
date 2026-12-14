import { blackFriday2026Metadata } from './configs/black-friday-2026';
import { cancellationFlowMetadata } from './configs/cancellation-flow';
import { degoogleMetadata } from './configs/degoogle';
import { monthlyNudgeMetadata } from './configs/monthly-nudge';
import { porkbunMetadata } from './configs/porkbun';
import { tryDuo2026Metadata } from './configs/try-duo-2026';
import { tryMailPlus0724Metadata } from './configs/try-mail-plus-0724';
import { tryMailPlus0926Metadata } from './configs/try-mail-plus-0926';
import { tryMailPlusMobile2026Metadata } from './configs/try-mail-plus-mobile-2026';
import { vpn15mMetadata } from './configs/vpn15m';
import type { CouponConfigMetadata } from './interface';

export const defaultCouponConfigMetadata: CouponConfigMetadata[] = [
    monthlyNudgeMetadata,
    vpn15mMetadata,
    blackFriday2026Metadata,
    cancellationFlowMetadata,
    tryMailPlus0724Metadata,
    tryMailPlus0926Metadata,
    tryMailPlusMobile2026Metadata,
    porkbunMetadata,
    tryDuo2026Metadata,
    degoogleMetadata,
];
