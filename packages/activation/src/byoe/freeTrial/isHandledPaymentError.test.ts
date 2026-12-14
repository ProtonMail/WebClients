import { isHandledPaymentError } from './isHandledPaymentError';

describe('isHandledPaymentError', () => {
    it('should be true for an error flagged by the payment processors', () => {
        expect(isHandledPaymentError(Object.assign(new Error('declined'), { ignore: true }))).toBe(true);
    });

    it.each([new Error('network'), { ignore: false }, 'ignore', null, undefined])('should be false for %p', (error) => {
        expect(isHandledPaymentError(error)).toBe(false);
    });
});
