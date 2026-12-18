import type { SearchFilter } from './searchFilters';
import { getSearchFilterLabel, getSearchFilterText, withSearchFilter } from './searchFilters';

describe('withSearchFilter', () => {
    it('adds a filter after the others', () => {
        expect(withSearchFilter([], { kind: 'hasAttachments' })).toEqual([{ kind: 'hasAttachments' }]);
    });

    it('replaces the filter of the same kind in place', () => {
        const filters: SearchFilter[] = [{ kind: 'hasAttachments' }];
        const replacement: SearchFilter = { kind: 'hasAttachments' };

        const result = withSearchFilter(filters, replacement);

        expect(result).toHaveLength(1);
        expect(result[0]).toBe(replacement);
    });
});

describe('pill text', () => {
    it('shows Has attachment without a prefix', () => {
        expect(getSearchFilterText({ kind: 'hasAttachments' })).toEqual({ value: 'Has attachment' });
        expect(getSearchFilterLabel({ kind: 'hasAttachments' })).toBe('Has attachment');
    });
});
