import type { ChargebeeIframeType } from './types';

// Third-party payment method brand name.
const IDEAL_BRAND_NAME = 'iDEAL';
const WERO_BRAND_NAME = 'Wero';
export const IDEAL_WERO_BRAND_NAME = `${IDEAL_BRAND_NAME} | ${WERO_BRAND_NAME}`;

/** A number width is the button's own width: the host adds the iframe body margin on both sides. */
export const CHARGEBEE_IFRAME_INITIAL_SIZES = {
    card: { initialHeight: 300, initialWidth: '100%' },
    'saved-card': { initialHeight: 0, initialWidth: '100%' },
    'direct-debit': { initialHeight: 0, initialWidth: '100%' },
    paypal: { initialHeight: 52, initialWidth: 150 },
    'apple-pay': { initialHeight: 52, initialWidth: '100%' },
    'google-pay': { initialHeight: 52, initialWidth: '100%' },
    ideal: { initialHeight: 56, initialWidth: '100%' },
} as const satisfies Record<ChargebeeIframeType, { initialHeight: number; initialWidth: number | '100%' }>;
