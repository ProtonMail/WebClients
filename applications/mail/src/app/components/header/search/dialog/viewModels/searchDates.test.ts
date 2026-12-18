import type { SearchDatePreset } from './searchDates';
import {
    SEARCH_DATE_PRESETS,
    formatSearchDayRange,
    getSearchDateRangeBounds,
    getSearchDatePresetBounds,
    getSearchDatePresetName,
} from './searchDates';

// A Tuesday afternoon in mid-September
const NOW = new Date(2026, 8, 15, 14, 30);

const bounds = (preset: SearchDatePreset, now = NOW) => {
    return getSearchDatePresetBounds(preset, now);
};

describe('getSearchDatePresetBounds', () => {
    it('counts today in the last 7 and 30 days', () => {
        expect(bounds('last7Days')).toEqual({ begin: new Date(2026, 8, 9) });
        expect(bounds('last30Days')).toEqual({ begin: new Date(2026, 7, 17) });
    });
});

describe('getSearchDatePresetName', () => {
    it('names every preset', () => {
        expect(SEARCH_DATE_PRESETS.map(getSearchDatePresetName)).toEqual(['Last 7 days', 'Last 30 days']);
    });
});

describe('formatSearchDayRange', () => {
    it('writes a single day once', () => {
        expect(formatSearchDayRange({ from: new Date(2026, 8, 12), to: new Date(2026, 8, 12) })).toBe('12 Sep 2026');
    });

    it('writes the month and year once within a month', () => {
        expect(formatSearchDayRange({ from: new Date(2026, 8, 1), to: new Date(2026, 8, 30) })).toBe('1 – 30 Sep 2026');
    });

    it('writes the year once within a year', () => {
        expect(formatSearchDayRange({ from: new Date(2026, 8, 28), to: new Date(2026, 9, 3) })).toBe(
            '28 Sep – 3 Oct 2026'
        );
    });

    it('writes both dates in full across New Year', () => {
        expect(formatSearchDayRange({ from: new Date(2026, 11, 20), to: new Date(2027, 0, 5) })).toBe(
            '20 Dec 2026 – 5 Jan 2027'
        );
    });
});

describe('getSearchDateRangeBounds', () => {
    it('includes both days of a custom range', () => {
        expect(
            getSearchDateRangeBounds({ from: new Date(2026, 8, 1, 10), to: new Date(2026, 8, 30, 10) }, NOW)
        ).toEqual({ begin: new Date(2026, 8, 1), end: new Date(2026, 9, 1) });
    });
});
