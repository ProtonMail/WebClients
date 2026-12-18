import { getUnixTime } from 'date-fns';

import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';

import { extractSearchParameters, filterFromUrl } from '../../../../../helpers/mailboxUrl';
import { getSearchQueryFromUrl, getSearchUrl, isEmptySearchQuery } from './searchQuery';

const NOW = new Date(2026, 8, 15, 14, 30);

const toLocation = (url: string) => {
    const [pathname, hash = ''] = url.split('#');
    return { pathname, hash: hash ? `#${hash}` : '', search: '', state: undefined };
};

describe('getSearchUrl', () => {
    it('searches the folder by its human ID', () => {
        expect(getSearchUrl({ folderID: MAILBOX_LABEL_IDS.ALL_MAIL, keyword: 'invoice', filters: [] }, NOW)).toBe(
            '/all-mail#keyword=invoice'
        );
        expect(getSearchUrl({ folderID: MAILBOX_LABEL_IDS.STARRED, keyword: 'invoice', filters: [] }, NOW)).toBe(
            '/starred#keyword=invoice'
        );
    });

    it('searches a custom folder by its ID', () => {
        expect(getSearchUrl({ folderID: 'folder-id', keyword: 'invoice', filters: [] }, NOW)).toBe(
            '/folder-id#keyword=invoice'
        );
    });

    it('trims the keyword and encodes it', () => {
        expect(getSearchUrl({ folderID: MAILBOX_LABEL_IDS.INBOX, keyword: '  big invoice ', filters: [] }, NOW)).toBe(
            '/inbox#keyword=big+invoice'
        );
    });

    it('carries Has attachment as a search criterion the results page reads back', () => {
        const url = getSearchUrl(
            {
                folderID: MAILBOX_LABEL_IDS.INBOX,
                keyword: '',
                filters: [{ kind: 'hasAttachments' }],
            },
            NOW
        );

        expect(url).toBe('/inbox#attachments=1');
        expect(extractSearchParameters(toLocation(url))).toMatchObject({ attachments: 1, keyword: undefined });
    });

    it('carries Unread as a criterion the list applies as its Unread filter', () => {
        const url = getSearchUrl(
            {
                folderID: MAILBOX_LABEL_IDS.ALL_MAIL,
                keyword: 'invoice',
                filters: [{ kind: 'unread' }, { kind: 'hasAttachments' }],
            },
            NOW
        );

        expect(url).toBe('/all-mail#keyword=invoice&attachments=1&unread=1');
        expect(filterFromUrl(toLocation(url))).toEqual({ Unread: 1 });
        expect(extractSearchParameters(toLocation(url))).toMatchObject({
            keyword: 'invoice',
            attachments: 1,
            unread: 1,
        });
    });

    it('makes a search of Unread alone', () => {
        expect(
            getSearchUrl({ folderID: MAILBOX_LABEL_IDS.INBOX, keyword: '', filters: [{ kind: 'unread' }] }, NOW)
        ).toBe('/inbox#unread=1');
    });
});

describe('getSearchUrl with Starred', () => {
    it('carries Starred as a search criterion, next to the folder', () => {
        const url = getSearchUrl(
            { folderID: MAILBOX_LABEL_IDS.INBOX, keyword: '', filters: [{ kind: 'starred' }] },
            NOW
        );

        expect(url).toBe('/inbox#starred=1');
        expect(extractSearchParameters(toLocation(url))).toMatchObject({ starred: 1 });
    });
});

describe('getSearchUrl with a label', () => {
    it('carries the label ID as a search criterion', () => {
        const url = getSearchUrl(
            {
                folderID: MAILBOX_LABEL_IDS.ALL_MAIL,
                keyword: '',
                filters: [{ kind: 'label', label: { id: 'label-id', name: 'Work' } }],
            },
            NOW
        );

        expect(url).toBe('/all-mail#label=label-id');
        expect(extractSearchParameters(toLocation(url))).toMatchObject({ label: 'label-id' });
    });
});

describe('getSearchUrl with a category', () => {
    it('carries the category by its human ID, apart from the inbox tab', () => {
        const url = getSearchUrl(
            {
                folderID: MAILBOX_LABEL_IDS.ALL_MAIL,
                keyword: '',
                filters: [{ kind: 'category', categoryID: MAILBOX_LABEL_IDS.CATEGORY_SOCIAL }],
            },
            NOW
        );

        expect(url).toBe('/all-mail#searchCategory=social');
        expect(extractSearchParameters(toLocation(url))).toMatchObject({
            category: MAILBOX_LABEL_IDS.CATEGORY_SOCIAL,
        });
    });
});

describe('getSearchUrl with a date', () => {
    it('carries the preset as its begin relative to now, open-ended, and its name', () => {
        const url = getSearchUrl(
            {
                folderID: MAILBOX_LABEL_IDS.ALL_MAIL,
                keyword: '',
                filters: [{ kind: 'date', range: { preset: 'last7Days' } }],
            },
            NOW
        );

        const begin = getUnixTime(new Date(2026, 8, 9));
        expect(url).toBe(`/all-mail#begin=${begin}&datePreset=last7Days`);
        expect(extractSearchParameters(toLocation(url))).toMatchObject({ begin });
    });

    it('carries a custom range with both days included, without a preset name', () => {
        const url = getSearchUrl(
            {
                folderID: MAILBOX_LABEL_IDS.ALL_MAIL,
                keyword: '',
                filters: [{ kind: 'date', range: { from: new Date(2026, 8, 1), to: new Date(2026, 8, 30) } }],
            },
            NOW
        );

        const begin = getUnixTime(new Date(2026, 8, 1));
        const end = getUnixTime(new Date(2026, 9, 1));
        expect(url).toBe(`/all-mail#begin=${begin}&end=${end}`);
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

const LABELS = [{ id: 'label-id', name: 'Work' }];

const readQuery = (url: string) => {
    return getSearchQueryFromUrl(
        toLocation(url),
        {
            getLabels: () => {
                return LABELS;
            },
        },
        NOW
    );
};

describe('getSearchQueryFromUrl', () => {
    it('reads back a search of Unread alone', () => {
        expect(readQuery('/inbox#unread=1')).toEqual({
            folderID: MAILBOX_LABEL_IDS.INBOX,
            keyword: '',
            filters: [{ kind: 'unread' }],
        });
    });

    it('reads back the query of a search URL', () => {
        const query = {
            folderID: MAILBOX_LABEL_IDS.SENT,
            keyword: 'big invoice',
            filters: [{ kind: 'hasAttachments' as const }],
        };

        expect(readQuery(getSearchUrl(query, NOW))).toEqual(query);
    });

    it('reads a custom folder by its ID', () => {
        expect(readQuery('/folder-id#keyword=invoice')).toEqual({
            folderID: 'folder-id',
            keyword: 'invoice',
            filters: [],
        });
    });

    it('reads Unread back from the list filter of a search', () => {
        expect(readQuery('/inbox#keyword=invoice&filter=unread')?.filters).toEqual([{ kind: 'unread' }]);
    });

    it('reads Starred back', () => {
        expect(readQuery('/inbox#starred=1')?.filters).toEqual([{ kind: 'starred' }]);
    });

    it('reads the label back by its ID, leaving out a label that no longer exists', () => {
        expect(readQuery('/inbox#label=label-id')?.filters).toEqual([
            { kind: 'label', label: { id: 'label-id', name: 'Work' } },
        ]);
        expect(readQuery('/inbox#label=deleted')?.filters).toEqual([]);
    });

    it('reads the category back', () => {
        expect(readQuery('/all-mail#searchCategory=social')?.filters).toEqual([
            { kind: 'category', categoryID: MAILBOX_LABEL_IDS.CATEGORY_SOCIAL },
        ]);
    });

    it('reads a date preset back by its name', () => {
        expect(readQuery('/all-mail#begin=1786485600&datePreset=last7Days')?.filters).toEqual([
            { kind: 'date', range: { preset: 'last7Days' } },
        ]);
        expect(readQuery('/all-mail#begin=1786485600&datePreset=unknown')?.filters).toEqual([
            { kind: 'date', range: { from: new Date(1786485600 * 1000), to: NOW } },
        ]);
    });

    it('reads other dates back as the days they cover', () => {
        const begin = getUnixTime(new Date(2026, 8, 1));
        const end = getUnixTime(new Date(2026, 9, 1));

        expect(readQuery(`/all-mail#begin=${begin}&end=${end}`)?.filters).toEqual([
            { kind: 'date', range: { from: new Date(2026, 8, 1), to: new Date(2026, 8, 30) } },
        ]);
        expect(readQuery(`/all-mail#begin=${begin}`)?.filters).toEqual([
            { kind: 'date', range: { from: new Date(2026, 8, 1), to: NOW } },
        ]);
    });

    it('leaves the date preset out once the dates are gone from the URL', () => {
        expect(readQuery('/all-mail#keyword=invoice&datePreset=last7Days')?.filters).toEqual([]);
    });

    it('is undefined when the page is not a search', () => {
        expect(readQuery('/inbox')).toBeUndefined();
        expect(readQuery('/inbox#filter=unread&page=2')).toBeUndefined();
    });
});
