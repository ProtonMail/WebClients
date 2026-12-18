import { addDays, format, isSameDay, isSameMonth, isSameYear, startOfDay, subDays } from 'date-fns';
import { c } from 'ttag';

import { dateLocale } from '@proton/shared/lib/i18n';

export type SearchDatePreset = 'last7Days' | 'last30Days';

/** In the order of the Date step. */
export const SEARCH_DATE_PRESETS: SearchDatePreset[] = ['last7Days', 'last30Days'];

export const isSearchDatePreset = (value: string | undefined): value is SearchDatePreset => {
    return SEARCH_DATE_PRESETS.includes(value as SearchDatePreset);
};

export const getSearchDatePresetName = (preset: SearchDatePreset): string => {
    switch (preset) {
        case 'last7Days':
            return c('Search date').t`Last 7 days`;
        case 'last30Days':
            return c('Search date').t`Last 30 days`;
    }
};

/** Results are on or after `begin`, and before `end`. Without `end`, the range runs until now. */
export interface SearchDateBounds {
    begin: Date;
    end?: Date;
}

/** Presets are relative to `now`, so they always cover the days up to the moment the search runs. */
export const getSearchDatePresetBounds = (preset: SearchDatePreset, now: Date): SearchDateBounds => {
    const today = startOfDay(now);
    switch (preset) {
        // Today and the days before it
        case 'last7Days':
            return { begin: subDays(today, 6) };
        case 'last30Days':
            return { begin: subDays(today, 29) };
    }
};

/** The days picked in the custom range picker, both included. */
export interface SearchDayRange {
    from: Date;
    to: Date;
}

/** A Date pill's range: a preset, or days picked in the custom range picker. */
export type SearchDateRange = { preset: SearchDatePreset } | SearchDayRange;

export const isSearchDayRange = (range: SearchDateRange): range is SearchDayRange => {
    return 'from' in range;
};

export const getSearchDateRangeBounds = (range: SearchDateRange, now: Date): SearchDateBounds => {
    if (!isSearchDayRange(range)) {
        return getSearchDatePresetBounds(range.preset, now);
    }
    return { begin: startOfDay(range.from), end: addDays(startOfDay(range.to), 1) };
};

/** A day as the search dialog writes it: "12 Sep 2026". */
export const formatSearchDay = (day: Date): string => {
    return format(day, 'd MMM yyyy', { locale: dateLocale });
};

/**
 * The shortest label for a range of days: "12 Sep 2026" for one day, "1 – 30 Sep 2026" within a month,
 * "28 Sep – 3 Oct 2026" within a year, and both dates in full otherwise.
 */
export const formatSearchDayRange = ({ from, to }: SearchDayRange): string => {
    if (isSameDay(from, to)) {
        return formatSearchDay(from);
    }
    if (isSameMonth(from, to)) {
        return `${format(from, 'd', { locale: dateLocale })} – ${formatSearchDay(to)}`;
    }
    if (isSameYear(from, to)) {
        return `${format(from, 'd MMM', { locale: dateLocale })} – ${formatSearchDay(to)}`;
    }
    return `${formatSearchDay(from)} – ${formatSearchDay(to)}`;
};

export const getSearchDateRangeName = (range: SearchDateRange): string => {
    return isSearchDayRange(range) ? formatSearchDayRange(range) : getSearchDatePresetName(range.preset);
};
