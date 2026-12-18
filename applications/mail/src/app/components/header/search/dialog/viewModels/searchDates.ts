import { startOfDay, subDays } from 'date-fns';
import { c } from 'ttag';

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
