import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';

import { extractSearchParameters, filterFromUrl } from '../../../../../helpers/mailboxUrl';
import { getSearchQueryFromUrl, getSearchUrl, isEmptySearchQuery } from './searchQuery';

const toLocation = (url: string) => {
    const [pathname, hash = ''] = url.split('#');
    return { pathname, hash: hash ? `#${hash}` : '', search: '', state: undefined };
};

describe('getSearchUrl', () => {
    it('searches the folder by its human ID', () => {
        expect(getSearchUrl({ folderID: MAILBOX_LABEL_IDS.ALL_MAIL, keyword: 'invoice', filters: [] })).toBe(
            '/all-mail#keyword=invoice'
        );
        expect(getSearchUrl({ folderID: MAILBOX_LABEL_IDS.STARRED, keyword: 'invoice', filters: [] })).toBe(
            '/starred#keyword=invoice'
        );
    });

    it('searches a custom folder by its ID', () => {
        expect(getSearchUrl({ folderID: 'folder-id', keyword: 'invoice', filters: [] })).toBe(
            '/folder-id#keyword=invoice'
        );
    });

    it('trims the keyword and encodes it', () => {
        expect(getSearchUrl({ folderID: MAILBOX_LABEL_IDS.INBOX, keyword: '  big invoice ', filters: [] })).toBe(
            '/inbox#keyword=big+invoice'
        );
    });

    it('carries Has attachment as a search criterion the results page reads back', () => {
        const url = getSearchUrl({
            folderID: MAILBOX_LABEL_IDS.INBOX,
            keyword: '',
            filters: [{ kind: 'hasAttachments' }],
        });

        expect(url).toBe('/inbox#attachments=1');
        expect(extractSearchParameters(toLocation(url))).toMatchObject({ attachments: 1, keyword: undefined });
    });

    it('carries Unread as a criterion the list applies as its Unread filter', () => {
        const url = getSearchUrl({
            folderID: MAILBOX_LABEL_IDS.ALL_MAIL,
            keyword: 'invoice',
            filters: [{ kind: 'unread' }, { kind: 'hasAttachments' }],
        });

        expect(url).toBe('/all-mail#keyword=invoice&attachments=1&unread=1');
        expect(filterFromUrl(toLocation(url))).toEqual({ Unread: 1 });
        expect(extractSearchParameters(toLocation(url))).toMatchObject({
            keyword: 'invoice',
            attachments: 1,
            unread: 1,
        });
    });

    it('makes a search of Unread alone', () => {
        const query = { folderID: MAILBOX_LABEL_IDS.INBOX, keyword: '', filters: [{ kind: 'unread' as const }] };
        const url = getSearchUrl(query);

        expect(url).toBe('/inbox#unread=1');
        expect(getSearchQueryFromUrl(toLocation(url))).toEqual(query);
    });
});

describe('getSearchUrl with Starred', () => {
    it('carries Starred as a search criterion, next to the folder', () => {
        const url = getSearchUrl({ folderID: MAILBOX_LABEL_IDS.INBOX, keyword: '', filters: [{ kind: 'starred' }] });

        expect(url).toBe('/inbox#starred=1');
        expect(extractSearchParameters(toLocation(url))).toMatchObject({ starred: 1 });
    });
});

describe('isEmptySearchQuery', () => {
    it('is empty with only blank words', () => {
        expect(isEmptySearchQuery({ folderID: MAILBOX_LABEL_IDS.INBOX, keyword: '  ', filters: [] })).toBe(true);
    });

    it('is not empty with a pill', () => {
        expect(
            isEmptySearchQuery({
                folderID: MAILBOX_LABEL_IDS.INBOX,
                keyword: '',
                filters: [{ kind: 'hasAttachments' }],
            })
        ).toBe(false);
    });
});

describe('getSearchQueryFromUrl', () => {
    it('reads back the query of a search URL', () => {
        const query = {
            folderID: MAILBOX_LABEL_IDS.SENT,
            keyword: 'big invoice',
            filters: [{ kind: 'hasAttachments' as const }],
        };

        expect(getSearchQueryFromUrl(toLocation(getSearchUrl(query)))).toEqual(query);
    });

    it('reads a custom folder by its ID', () => {
        expect(getSearchQueryFromUrl(toLocation('/folder-id#keyword=invoice'))).toEqual({
            folderID: 'folder-id',
            keyword: 'invoice',
            filters: [],
        });
    });

    it('reads Unread back from the list filter of a search', () => {
        expect(getSearchQueryFromUrl(toLocation('/inbox#keyword=invoice&filter=unread'))?.filters).toEqual([
            { kind: 'unread' },
        ]);
    });

    it('reads Starred back', () => {
        expect(getSearchQueryFromUrl(toLocation('/inbox#starred=1'))?.filters).toEqual([{ kind: 'starred' }]);
    });

    it('is undefined when the page is not a search', () => {
        expect(getSearchQueryFromUrl(toLocation('/inbox'))).toBeUndefined();
        expect(getSearchQueryFromUrl(toLocation('/inbox#filter=unread&page=2'))).toBeUndefined();
    });
});
