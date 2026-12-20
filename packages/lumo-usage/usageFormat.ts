import { DAY } from '@proton/shared/lib/constants';
import { dateLocale } from '@proton/shared/lib/i18n';

export const formatTokenCount = (n: number): string => {
    if (n >= 999_950) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
    return String(n);
};

export const shortDayLabel = (isoDate: string) =>
    new Date(isoDate).toLocaleDateString(dateLocale.code, { month: 'short', day: 'numeric', timeZone: 'UTC' });

const toISODate = (date: Date) => date.toISOString().slice(0, 10);

/** The `dayCount` UTC dates up to `now`'s, oldest first, as YYYY-MM-DD */
export const getLastUtcDates = (dayCount: number, now: Date): string[] =>
    Array.from({ length: dayCount }, (_, i) => toISODate(new Date(now.getTime() - (dayCount - 1 - i) * DAY)));
