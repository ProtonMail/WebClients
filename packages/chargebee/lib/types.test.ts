import { getButtonMessageType, getSetPaymentIntentMessageType } from './types';

it.each([
    ['paypal', 'authorized', 'paypal-authorized'],
    ['paypal', 'failed', 'paypal-failed'],
    ['paypal', 'clicked', 'paypal-clicked'],
    ['paypal', 'cancelled', 'paypal-cancelled'],
    ['apple-pay', 'authorized', 'apple-pay-authorized'],
    ['apple-pay', 'failed', 'apple-pay-failed'],
    ['apple-pay', 'clicked', 'apple-pay-clicked'],
    ['apple-pay', 'cancelled', 'apple-pay-cancelled'],
    ['google-pay', 'authorized', 'google-pay-authorized'],
    ['google-pay', 'failed', 'google-pay-failed'],
    ['google-pay', 'clicked', 'google-pay-clicked'],
    ['google-pay', 'cancelled', 'google-pay-cancelled'],
    ['ideal', 'authorized', 'ideal-authorized'],
    ['ideal', 'failed', 'ideal-failed'],
    ['ideal', 'clicked', 'ideal-clicked'],
    ['ideal', 'cancelled', 'ideal-cancelled'],
] as const)('%s %s message is %s', (type, event, messageType) => {
    expect(getButtonMessageType(type, event)).toBe(messageType);
});

it.each([
    ['paypal', 'set-paypal-payment-intent'],
    ['apple-pay', 'set-apple-pay-payment-intent'],
    ['google-pay', 'set-google-pay-payment-intent'],
    ['ideal', 'set-ideal-payment-intent'],
] as const)('%s payment intent message is %s', (type, messageType) => {
    expect(getSetPaymentIntentMessageType(type)).toBe(messageType);
});
