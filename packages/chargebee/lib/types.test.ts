import {
    applePayAuthorizedMessageType,
    applePayCancelledMessageType,
    applePayClickedMessageType,
    applePayFailedMessageType,
    getButtonMessageType,
    getSetPaymentIntentMessageType,
    googlePayAuthorizedMessageType,
    googlePayCancelledMessageType,
    googlePayClickedMessageType,
    googlePayFailedMessageType,
    idealAuthorizedMessageType,
    idealCancelledMessageType,
    idealClickedMessageType,
    idealFailedMessageType,
    paypalAuthorizedMessageType,
    paypalCancelledMessageType,
    paypalClickedMessageType,
    paypalFailedMessageType,
} from './types';

it.each([
    ['paypal', 'authorized', paypalAuthorizedMessageType],
    ['paypal', 'failed', paypalFailedMessageType],
    ['paypal', 'clicked', paypalClickedMessageType],
    ['paypal', 'cancelled', paypalCancelledMessageType],
    ['apple-pay', 'authorized', applePayAuthorizedMessageType],
    ['apple-pay', 'failed', applePayFailedMessageType],
    ['apple-pay', 'clicked', applePayClickedMessageType],
    ['apple-pay', 'cancelled', applePayCancelledMessageType],
    ['google-pay', 'authorized', googlePayAuthorizedMessageType],
    ['google-pay', 'failed', googlePayFailedMessageType],
    ['google-pay', 'clicked', googlePayClickedMessageType],
    ['google-pay', 'cancelled', googlePayCancelledMessageType],
    ['ideal', 'authorized', idealAuthorizedMessageType],
    ['ideal', 'failed', idealFailedMessageType],
    ['ideal', 'clicked', idealClickedMessageType],
    ['ideal', 'cancelled', idealCancelledMessageType],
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
