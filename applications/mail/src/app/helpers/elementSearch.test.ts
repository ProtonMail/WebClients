import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';

import { getSearchSort, isAttachmentsOnly, isSameSearch, isSearch, withoutUnknownLabel } from './elementSearch';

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

describe('getSearchSort', () => {
    const keywordBetweenDates = { keyword: 'invoice', begin: 1796857200, end: 1797116400 };

    it('sorts a keyword search between dates in the inbox by time', () => {
        expect(getSearchSort({ sort: 'SnoozeTime', desc: true }, keywordBetweenDates, MAILBOX_LABEL_IDS.INBOX)).toEqual(
            { sort: 'Time', desc: true }
        );
    });

    it('keeps oldest first in the inbox', () => {
        expect(
            getSearchSort({ sort: 'SnoozeTime', desc: false }, keywordBetweenDates, MAILBOX_LABEL_IDS.INBOX)
        ).toEqual({ sort: 'Time', desc: false });
    });

    it('sorts a keyword search between dates in Snoozed newest first, undoing its reversed order', () => {
        expect(
            getSearchSort({ sort: 'SnoozeTime', desc: false }, keywordBetweenDates, MAILBOX_LABEL_IDS.SNOOZED)
        ).toEqual({ sort: 'Time', desc: true });
    });

    it('keeps sorting by snooze time without a keyword or without dates', () => {
        const sort = { sort: 'SnoozeTime', desc: true } as const;

        expect(getSearchSort(sort, { begin: 1796857200 }, MAILBOX_LABEL_IDS.INBOX)).toBe(sort);
        expect(getSearchSort(sort, { keyword: 'invoice' }, MAILBOX_LABEL_IDS.INBOX)).toBe(sort);
    });

    it('keeps other sorts', () => {
        const sort = { sort: 'Size', desc: true } as const;

        expect(getSearchSort(sort, keywordBetweenDates, MAILBOX_LABEL_IDS.INBOX)).toBe(sort);
    });
});
