import { fr } from 'date-fns/locale';

import { setDateLocales } from '@proton/shared/lib/i18n';
import { enUSLocale } from '@proton/shared/lib/i18n/dateFnLocales';

import { formatBillingMonth, formatBillingPeriod } from './billingPeriod';

afterEach(() => {
    setDateLocales({ dateLocale: enUSLocale });
});

describe('formatBillingPeriod', () => {
    it('formats a YYYY-MM period as the short month and the year', () => {
        expect(formatBillingPeriod('2026-04')).toBe('Apr, 2026');
    });

    it('follows a language change after the module loads', () => {
        setDateLocales({ dateLocale: fr });
        expect(formatBillingPeriod('2026-04')).toBe('avr., 2026');
    });
});

describe('formatBillingMonth', () => {
    it('formats a YYYY-MM period as the full month and the year', () => {
        expect(formatBillingMonth('2026-04')).toBe('April 2026');
    });

    it('keeps December in the same year', () => {
        expect(formatBillingMonth('2026-12')).toBe('December 2026');
    });
});
