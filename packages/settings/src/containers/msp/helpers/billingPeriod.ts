import { format } from 'date-fns';

import { dateLocale } from '@proton/shared/lib/i18n';

const getFirstDayOfMonth = (yearMonth: string) => {
    const [year, month] = yearMonth.split('-').map(Number);
    return new Date(year, month - 1, 1);
};

export const formatBillingPeriod = (yearMonth: string): string =>
    format(getFirstDayOfMonth(yearMonth), 'MMM, yyyy', { locale: dateLocale });

export const formatBillingMonth = (yearMonth: string): string =>
    format(getFirstDayOfMonth(yearMonth), 'LLLL yyyy', { locale: dateLocale });
