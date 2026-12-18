import { isAttachmentsOnly, isSameSearch, isSearch, withoutUnknownLabel } from './elementSearch';

describe('isSearch', () => {
    it('is a search with only the attachments criterion', () => {
        expect(isSearch({ attachments: 1 })).toBe(true);
    });

    it('is a search with only the unread criterion', () => {
        expect(isSearch({ unread: 1 })).toBe(true);
    });

    it('is a search with only the starred criterion', () => {
        expect(isSearch({ starred: 1 })).toBe(true);
    });

    it('is not a search without any criterion', () => {
        expect(isSearch({})).toBe(false);
    });
});

describe('isSameSearch', () => {
    it('tells searches apart by the attachments criterion', () => {
        expect(isSameSearch({ keyword: 'x', attachments: 1 }, { keyword: 'x' })).toBe(false);
    });
});

describe('isAttachmentsOnly', () => {
    it('reads the list filter and the search criterion', () => {
        expect(isAttachmentsOnly({ Attachments: 1 }, {})).toBe(true);
        expect(isAttachmentsOnly({}, { attachments: 1 })).toBe(true);
        expect(isAttachmentsOnly({}, {})).toBe(false);
    });
});

describe('withoutUnknownLabel', () => {
    it('keeps a label the user has', () => {
        expect(withoutUnknownLabel({ keyword: 'x', label: 'label-id' }, ['label-id'])).toEqual({
            keyword: 'x',
            label: 'label-id',
        });
    });

    it('drops a label the user does not have', () => {
        expect(withoutUnknownLabel({ keyword: 'x', label: 'deleted-id' }, ['label-id'])).toEqual({
            keyword: 'x',
            label: undefined,
        });
    });
});
