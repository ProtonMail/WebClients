/**
 * The payment processors flag with `ignore` the errors the user already sees (an invalid field in the card form, a
 * declined card shown in a notification). Those are neither reported nor repeated in the modal.
 */
export const isHandledPaymentError = (error: unknown) =>
    typeof error === 'object' && error !== null && 'ignore' in error && error.ignore === true;
