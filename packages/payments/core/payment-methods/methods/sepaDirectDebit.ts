import { PAYMENT_METHOD_TYPES } from '../../constants';
import type { PaymentMethodFlow } from '../../interface';
import { type PaymentMethodsContext, isB2BPlan, isBF2025Offer } from '../context';
import type { PaymentMethodConfig } from '../types';

const directDebitEnabledFlows: PaymentMethodFlow[] = [
    'signup',
    'signup-pass',
    'signup-pass-upgrade',
    'signup-wallet',
    'signup-v2',
    'signup-v2-upgrade',
    'signup-vpn',
    'subscription',
];

export const flowSupportsSepaDirectDebit = ({ flow }: PaymentMethodsContext) => directDebitEnabledFlows.includes(flow);

const sepaCountries = new Set([
    // EU Member States
    'AT',
    'BE',
    'BG',
    'HR',
    'CY',
    'CZ',
    'DK',
    'EE',
    'FI',
    'FR',
    'DE',
    'GR',
    'HU',
    'IE',
    'IT',
    'LV',
    'LT',
    'LU',
    'MT',
    'NL',
    'PL',
    'PT',
    'RO',
    'SK',
    'SI',
    'ES',
    'SE',
    // Additional SEPA Members
    'IS',
    'LI',
    'NO',
    'CH',
    'GB',
    'AD',
    'MC',
    'SM',
    'VA',
]);

const isSepaDirectDebitAvailable = (context: PaymentMethodsContext) => {
    const { billingAddress, enableSepa, enableSepaB2C, isTrial } = context;

    if (!enableSepa) {
        return false;
    }

    const billingCountrySupportsSEPA = billingAddress?.CountryCode
        ? sepaCountries.has(billingAddress.CountryCode)
        : false;

    return (
        flowSupportsSepaDirectDebit(context) &&
        billingCountrySupportsSEPA &&
        !isBF2025Offer(context) &&
        // separate flag for B2C plans
        (isB2BPlan(context) || !!enableSepaB2C) &&
        !isTrial
    );
};

export const sepaDirectDebit = {
    type: PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT,
    savable: true,
    directDebit: true,
    telemetryName: 'sepa',
    vendorStateKey: 'Card',
    savedRequires3ds: false,
    currencies: ['EUR'],
    isAvailable: isSepaDirectDebitAvailable,
} as const satisfies PaymentMethodConfig<PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT>;
