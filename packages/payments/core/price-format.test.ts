import type { Currency } from './interface';
import { formatPriceWithoutCurrency, getSimplePriceString } from './price-format';

describe('getSimplePriceString', () => {
    const NBSP = '\u00A0';

    it('should return a String', () => {
        expect(getSimplePriceString('EUR', 111)).toBe(`1.11${NBSP}€`);
    });

    it('should support CHF', () => {
        expect(getSimplePriceString('CHF', 111)).toBe(`CHF${NBSP}1.11`);
    });

    it('should support USD', () => {
        expect(getSimplePriceString('USD', 111)).toBe('US$1.11');
    });

    it('should support BRL', () => {
        expect(getSimplePriceString('BRL', 111)).toBe(`BRL${NBSP}1.11`);
    });

    it('should remove .00 when needed', () => {
        expect(getSimplePriceString('EUR', 100)).toBe(`1${NBSP}€`);
        expect(getSimplePriceString('EUR', 10000)).toBe(`100${NBSP}€`);
        expect(getSimplePriceString('EUR', 10001)).toBe(`100.01${NBSP}€`);
        expect(getSimplePriceString('EUR', 10010)).toBe(`100.10${NBSP}€`);
    });

    it('should return negative amount', () => {
        expect(getSimplePriceString('EUR', -123)).toBe(`-1.23${NBSP}€`);
        expect(getSimplePriceString('CHF', -111)).toBe(`-CHF${NBSP}1.11`);
        expect(getSimplePriceString('USD', -111)).toBe('-US$1.11');
        expect(getSimplePriceString('BRL', -111)).toBe(`-BRL${NBSP}1.11`);
    });

    it('should support suffix', () => {
        expect(getSimplePriceString('EUR', 111, ' / month')).toBe(`1.11${NBSP}€ / month`);
    });

    it('should render PLN', () => {
        expect(getSimplePriceString('PLN', 123)).toBe(`1.23${NBSP}zł`);
    });

    it('should render JPY', () => {
        expect(getSimplePriceString('JPY', 123)).toBe(`¥123`);
    });

    it('should render KRW', () => {
        expect(getSimplePriceString('KRW', 123)).toBe(`₩123`);
    });

    it('should render SGD', () => {
        expect(getSimplePriceString('SGD', 123)).toBe(`SGD${NBSP}1.23`);
    });

    it('should render HKD', () => {
        expect(getSimplePriceString('HKD', 123)).toBe(`HK$1.23`);
    });

    it('should render unknown currencies', () => {
        expect(getSimplePriceString('XXX' as any, 123)).toBe(`XXX${NBSP}1.23`);
        expect(getSimplePriceString('XXX' as any, -123)).toBe(`-XXX${NBSP}1.23`);

        expect(getSimplePriceString('DKK' as any, 123)).toBe(`DKK${NBSP}1.23`);
        expect(getSimplePriceString('DKK' as any, -123)).toBe(`-DKK${NBSP}1.23`);
    });

    it('should render store currencies without minor units as whole amounts', () => {
        expect(getSimplePriceString('CLP' as Currency, 10490)).toBe(`CLP${NBSP}10490`);
        expect(getSimplePriceString('CLP' as Currency, -10490)).toBe(`-CLP${NBSP}10490`);
        expect(getSimplePriceString('VND' as Currency, 59000)).toBe(`VND${NBSP}59000`);
    });

    it('should render other store currencies with two decimals', () => {
        expect(getSimplePriceString('JOD' as Currency, 4990)).toBe(`JOD${NBSP}49.90`);
        expect(getSimplePriceString('HUF' as Currency, 499000)).toBe(`HUF${NBSP}4990`);
        expect(getSimplePriceString('COP' as Currency, 1990050)).toBe(`COP${NBSP}19900.50`);
    });

    it('should render a malformed currency code with two decimals', () => {
        expect(getSimplePriceString('US' as Currency, 10490)).toBe(`US${NBSP}104.90`);
    });
});

describe('humanPrice', () => {
    it('should return a String', () => {
        expect(formatPriceWithoutCurrency(111, 'USD')).toBe('1.11');
    });

    it('should support divisor', () => {
        expect(formatPriceWithoutCurrency(100, 'JPY')).toBe('100');
    });

    it('should remove .00 when needed', () => {
        expect(formatPriceWithoutCurrency(100, 'USD')).toBe('1');
        expect(formatPriceWithoutCurrency(120, 'USD')).toBe('1.20');
        expect(formatPriceWithoutCurrency(123, 'USD')).toBe('1.23');
    });

    it('should return positive amount', () => {
        expect(formatPriceWithoutCurrency(-100, 'USD')).toBe('1');
        expect(formatPriceWithoutCurrency(-123, 'USD')).toBe('1.23');
    });
});
