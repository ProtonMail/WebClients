import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';

import { getSearchQueryFromUrl, getSearchUrl } from './searchQuery';

describe('getSearchUrl', () => {
    it('searches the folder by its human ID', () => {
        expect(getSearchUrl({ folderID: MAILBOX_LABEL_IDS.ALL_MAIL, keyword: 'invoice' })).toBe(
            '/all-mail#keyword=invoice'
        );
        expect(getSearchUrl({ folderID: MAILBOX_LABEL_IDS.STARRED, keyword: 'invoice' })).toBe(
            '/starred#keyword=invoice'
        );
    });

    it('searches a custom folder by its ID', () => {
        expect(getSearchUrl({ folderID: 'folder-id', keyword: 'invoice' })).toBe('/folder-id#keyword=invoice');
    });

    it('trims the keyword and encodes it', () => {
        expect(getSearchUrl({ folderID: MAILBOX_LABEL_IDS.INBOX, keyword: '  big invoice ' })).toBe(
            '/inbox#keyword=big+invoice'
        );
    });
});

const toLocation = (url: string) => {
    const [pathname, hash = ''] = url.split('#');
    return { pathname, hash: hash ? `#${hash}` : '', search: '', state: undefined };
};

describe('getSearchQueryFromUrl', () => {
    it('reads back the query of a search URL', () => {
        const query = { folderID: MAILBOX_LABEL_IDS.SENT, keyword: 'big invoice' };

        expect(getSearchQueryFromUrl(toLocation(getSearchUrl(query)))).toEqual(query);
    });

    it('reads a custom folder by its ID', () => {
        expect(getSearchQueryFromUrl(toLocation('/folder-id#keyword=invoice'))).toEqual({
            folderID: 'folder-id',
            keyword: 'invoice',
        });
    });

    it('is undefined when the page is not a search', () => {
        expect(getSearchQueryFromUrl(toLocation('/inbox'))).toBeUndefined();
        expect(getSearchQueryFromUrl(toLocation('/inbox#filter=unread&page=2'))).toBeUndefined();
    });
});
