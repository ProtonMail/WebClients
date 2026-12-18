import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';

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
    it('shows a label with its prefix', () => {
        const filter: SearchFilter = { kind: 'label', label: { id: 'l', name: 'Board meetings' } };

        expect(getSearchFilterText(filter)).toEqual({ prefix: 'Label:', value: 'Board meetings' });
        expect(getSearchFilterLabel(filter)).toBe('Label: Board meetings');
    });

    it('shows a category with its prefix', () => {
        expect(getSearchFilterLabel({ kind: 'category', categoryID: MAILBOX_LABEL_IDS.CATEGORY_PROMOTIONS })).toBe(
            'Category: Promotions'
        );
    });

    it('shows a date preset by its name', () => {
        expect(getSearchFilterLabel({ kind: 'date', range: { preset: 'last7Days' } })).toBe('Date: Last 7 days');
    });

    it('shows Has attachment without a prefix', () => {
        expect(getSearchFilterText({ kind: 'hasAttachments' })).toEqual({ value: 'Has attachment' });
        expect(getSearchFilterLabel({ kind: 'hasAttachments' })).toBe('Has attachment');
    });
});
