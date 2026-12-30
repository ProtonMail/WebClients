import { formatCredits } from './apiTokenPricing';

describe('formatCredits', () => {
    it('counts credits without a currency', () => {
        expect(formatCredits(25)).toBe('25 credits');
        expect(formatCredits(1)).toBe('1 credit');
        expect(formatCredits(0)).toBe('0 credits');
    });

    it('falls back to zero for non-finite amounts', () => {
        expect(formatCredits(NaN)).toBe('0 credits');
        expect(formatCredits(Infinity)).toBe('0 credits');
        expect(formatCredits(-Infinity)).toBe('0 credits');
    });

    it('keeps up to two decimals', () => {
        expect(formatCredits(4.9999659)).toBe('5 credits');
        expect(formatCredits(4.99)).toBe('4.99 credits');
        expect(formatCredits(0.25)).toBe('0.25 credits');
        expect(formatCredits(5.558)).toBe('5.56 credits');
    });

    it('picks singular or plural from the rounded amount', () => {
        expect(formatCredits(0.999)).toBe('1 credit');
        expect(formatCredits(1.001)).toBe('1 credit');
        expect(formatCredits(1.5)).toBe('1.5 credits');
    });

    it('does not round a small positive cost down to zero', () => {
        expect(formatCredits(0.004)).toBe('less than 0.01 credits');
    });

    it('keeps small overdrafts visible', () => {
        expect(formatCredits(-0.004)).toBe('overdrawn by less than 0.01 credits');
        expect(formatCredits(-0.005)).toBe('-0.01 credits');
    });

    it('rounds overdrafts like positive amounts and uses the magnitude for plurals', () => {
        expect(formatCredits(-0.999)).toBe('-1 credit');
        expect(formatCredits(-123.278297)).toBe('-123.28 credits');
    });

    it('groups thousands', () => {
        expect(formatCredits(12500)).toBe('12,500 credits');
    });
});
