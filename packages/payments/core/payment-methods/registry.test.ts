import type { IntentPaymentType } from '../api/api';
import { PAYMENT_METHOD_TYPES } from '../constants';
import { savedMethodRequires3DS } from '../createPaymentToken';
import type { SavedMethodType } from '../interface';
import type { PaymentProcessorType } from '../payment-processors/interface';
import { isDirectDebitPaymentMethod, isSavablePaymentMethod } from './helpers';
import { type ButtonMethodType, type WalletMethodType, paymentMethodRegistry } from './registry';
import type { PaymentMethodConfig } from './types';

const rows = Object.entries(paymentMethodRegistry) as [PAYMENT_METHOD_TYPES, PaymentMethodConfig][];

describe('payment method registry', () => {
    it('gives every method a distinct telemetry name', () => {
        const names = rows.map(([, config]) => config.telemetryName);
        expect(new Set(names).size).toBe(names.length);
    });

    // getUsedMethods hides any saved method whose vendor state it cannot look up
    it.each(rows.filter(([, config]) => config.savable))('savable method %s declares a vendor state key', (_, config) =>
        expect(config.vendorStateKey).toBeTruthy()
    );

    it('is what isSavablePaymentMethod reads', () => {
        rows.forEach(([type, config]) => expect(isSavablePaymentMethod(type)).toBe(config.savable));
    });

    it('marks exactly SEPA and iDEAL as direct debit', () => {
        const directDebitTypes = rows.map(([type]) => type).filter(isDirectDebitPaymentMethod);
        expect(new Set(directDebitTypes)).toEqual(
            new Set([PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT, PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL])
        );
    });
});

it.each([
    [
        PAYMENT_METHOD_TYPES.CHARGEBEE_CARD,
        {
            kind: 'card',
            savable: true,
            directDebit: false,
            telemetryName: 'card',
            vendorStateKey: 'Card',
            currencies: null,
        },
    ],
    [
        PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL,
        {
            kind: 'paypal',
            savable: true,
            directDebit: false,
            telemetryName: 'paypal',
            vendorStateKey: 'Paypal',
            currencies: null,
        },
    ],
    [
        PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT,
        {
            kind: 'sepa',
            savable: true,
            directDebit: true,
            telemetryName: 'sepa',
            vendorStateKey: 'Card',
            currencies: ['EUR'],
        },
    ],
    [
        PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL,
        {
            kind: 'ideal',
            savable: true,
            directDebit: true,
            telemetryName: 'ideal',
            vendorStateKey: 'Ideal',
            currencies: ['EUR'],
        },
    ],
    [
        PAYMENT_METHOD_TYPES.APPLE_PAY,
        {
            kind: 'wallet',
            savable: true,
            directDebit: false,
            telemetryName: 'apple_pay',
            vendorStateKey: 'Apple',
            currencies: null,
        },
    ],
    [
        PAYMENT_METHOD_TYPES.GOOGLE_PAY,
        {
            kind: 'wallet',
            savable: true,
            directDebit: false,
            telemetryName: 'google_pay',
            vendorStateKey: 'Google',
            currencies: null,
        },
    ],
    [
        PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN,
        {
            kind: 'bitcoin',
            savable: false,
            directDebit: false,
            telemetryName: 'bitcoin',
            vendorStateKey: 'Bitcoin',
            currencies: null,
        },
    ],
    [
        PAYMENT_METHOD_TYPES.CASH,
        {
            kind: 'cash',
            savable: false,
            directDebit: false,
            telemetryName: 'cash',
            vendorStateKey: 'Cash',
            currencies: null,
        },
    ],
    [
        PAYMENT_METHOD_TYPES.TOKEN,
        {
            kind: 'token',
            savable: false,
            directDebit: false,
            telemetryName: 'token',
            vendorStateKey: null,
            currencies: null,
        },
    ],
])('registry row of %s', (type, fields) => {
    expect(paymentMethodRegistry[type]).toMatchObject(fields);
});

it.each([
    [
        PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL,
        {
            iframeType: 'paypal',
            bePaymentType: 'paypal',
            threeDs: false,
            reinitOnFailure: false,
            getNotChargeableMessage: null,
        },
    ],
    [
        PAYMENT_METHOD_TYPES.APPLE_PAY,
        {
            iframeType: 'apple-pay',
            bePaymentType: PAYMENT_METHOD_TYPES.APPLE_PAY,
            threeDs: false,
            reinitOnFailure: false,
            getNotChargeableMessage: null,
        },
    ],
    [
        PAYMENT_METHOD_TYPES.GOOGLE_PAY,
        {
            iframeType: 'google-pay',
            bePaymentType: PAYMENT_METHOD_TYPES.GOOGLE_PAY,
            threeDs: true,
            reinitOnFailure: true,
            getNotChargeableMessage: expect.any(Function),
        },
    ],
] as const)('button of %s', (type, button) => {
    expect(paymentMethodRegistry[type].button).toStrictEqual(button);
});

it.each([
    [PAYMENT_METHOD_TYPES.CHARGEBEE_CARD, true],
    [PAYMENT_METHOD_TYPES.GOOGLE_PAY, true],
    [PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL, false],
    [PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT, false],
    [PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL, false],
    [PAYMENT_METHOD_TYPES.APPLE_PAY, false],
    [PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN, false],
    [PAYMENT_METHOD_TYPES.CASH, false],
    [PAYMENT_METHOD_TYPES.TOKEN, false],
])('saved %s requires 3DS: %s', (type, requires3ds) => {
    expect(savedMethodRequires3DS(type)).toBe(requires3ds);
});

it('has a saved payment method type for every savable method', () => {
    type SavableMethodType = Extract<(typeof paymentMethodRegistry)[PAYMENT_METHOD_TYPES], { savable: true }>['type'];
    expectTypeOf<SavableMethodType>().toEqualTypeOf<SavedMethodType>();
});

it('has a payment processor for every method but cash and token', () => {
    expectTypeOf<PaymentProcessorType>().toEqualTypeOf<
        | PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN
        | PAYMENT_METHOD_TYPES.CHARGEBEE_CARD
        | PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL
        | PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL
        | PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT
        | PAYMENT_METHOD_TYPES.APPLE_PAY
        | PAYMENT_METHOD_TYPES.GOOGLE_PAY
        | 'saved-chargebee'
    >();
});

it('requests a payment intent for paypal, iDEAL, the wallets and SEPA', () => {
    expectTypeOf<IntentPaymentType>().toEqualTypeOf<
        | 'paypal'
        | 'ideal'
        | PAYMENT_METHOD_TYPES.APPLE_PAY
        | PAYMENT_METHOD_TYPES.GOOGLE_PAY
        | PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT
    >();
});

it('derives the wallet and button types from the rows', () => {
    expectTypeOf<WalletMethodType>().toEqualTypeOf<PAYMENT_METHOD_TYPES.APPLE_PAY | PAYMENT_METHOD_TYPES.GOOGLE_PAY>();
    expectTypeOf<ButtonMethodType>().toEqualTypeOf<
        PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL | PAYMENT_METHOD_TYPES.APPLE_PAY | PAYMENT_METHOD_TYPES.GOOGLE_PAY
    >();
});
