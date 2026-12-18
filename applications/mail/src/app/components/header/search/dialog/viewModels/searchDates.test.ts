import type { SearchDatePreset } from './searchDates';
import { SEARCH_DATE_PRESETS, getSearchDatePresetBounds, getSearchDatePresetName } from './searchDates';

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
