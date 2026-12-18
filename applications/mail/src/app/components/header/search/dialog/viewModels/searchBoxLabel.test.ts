import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';

import { getSearchBoxLabel } from './searchBoxLabel';

const ALL_MAIL = { id: MAILBOX_LABEL_IDS.ALL_MAIL, name: 'All mail', isCustom: false, depth: 0 };

describe('getSearchBoxLabel', () => {
    it('invites to search when the page is not a search', () => {
        expect(getSearchBoxLabel(undefined)).toBe('Search messages');
    });

    it('reads the folder and the words of the current search', () => {
        expect(
            getSearchBoxLabel({ query: { folderID: ALL_MAIL.id, keyword: ' invoice ', filters: [] }, folder: ALL_MAIL })
        ).toBe('Current search: All mail, invoice. Change search');
    });

    it('reads the filters between the folder and the words', () => {
        expect(
            getSearchBoxLabel({
                query: { folderID: ALL_MAIL.id, keyword: 'invoice', filters: [{ kind: 'hasAttachments' }] },
                folder: ALL_MAIL,
            })
        ).toBe('Current search: All mail, Has attachment, invoice. Change search');
    });

    it('reads only the folder without words', () => {
        expect(
            getSearchBoxLabel({ query: { folderID: ALL_MAIL.id, keyword: '', filters: [] }, folder: ALL_MAIL })
        ).toBe('Current search: All mail. Change search');
    });
});
