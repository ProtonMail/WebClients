import { isAttachmentsOnly, isSameSearch, isSearch } from './elementSearch';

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
