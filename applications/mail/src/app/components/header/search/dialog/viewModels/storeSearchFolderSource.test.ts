import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import type { Folder } from '@proton/shared/lib/interfaces/Folder';
import type { MailSettings } from '@proton/shared/lib/interfaces/MailSettings';
import { SHOW_MOVED } from '@proton/shared/lib/mail/mailSettings';

import { createStoreSearchFolderSource } from './storeSearchFolderSource';

const folder = (ID: string, Name: string, ParentID?: string, Order = 0) => {
    return { ID, Name, ParentID, Order } as Folder;
};

const createSource = (folders: Folder[], ShowMoved = SHOW_MOVED.NONE) => {
    return createStoreSearchFolderSource(() => {
        return { folders, mailSettings: { ShowMoved } as MailSettings };
    });
};

describe('createStoreSearchFolderSource', () => {
    it('picks Sent and Drafts with or without moved messages as the settings show them', () => {
        expect(createSource([]).getStandardFolder('sent').id).toBe(MAILBOX_LABEL_IDS.SENT);
        expect(createSource([], SHOW_MOVED.DRAFTS_AND_SENT).getStandardFolder('sent').id).toBe(
            MAILBOX_LABEL_IDS.ALL_SENT
        );
        expect(createSource([], SHOW_MOVED.DRAFTS_AND_SENT).getStandardFolder('drafts').id).toBe(
            MAILBOX_LABEL_IDS.ALL_DRAFTS
        );
    });

    it('searches All mail with Trash and Spam', () => {
        expect(createSource([]).getStandardFolder('allMail').id).toBe(MAILBOX_LABEL_IDS.ALL_MAIL);
    });

    it('finds any folder by its ID, including those the menu does not list', () => {
        const source = createSource([folder('a', 'Work')]);

        expect(source.getFolder(MAILBOX_LABEL_IDS.TRASH)).toEqual({
            id: MAILBOX_LABEL_IDS.TRASH,
            name: 'Trash',
            isCustom: false,
            depth: 0,
        });
        expect(source.getFolder('a')).toMatchObject({ id: 'a', name: 'Work', isCustom: true });
        expect(source.getFolder('unknown')).toBeUndefined();
    });

    it('lists custom folders in tree order with their depth', () => {
        const folders = [
            folder('b', 'Travel', undefined, 1),
            folder('a', 'Work', undefined, 0),
            folder('c', 'Taxes', 'a'),
        ];

        expect(createSource(folders).getCustomFolders()).toEqual([
            { id: 'a', name: 'Work', isCustom: true, depth: 0 },
            { id: 'c', name: 'Taxes', isCustom: true, depth: 1 },
            { id: 'b', name: 'Travel', isCustom: true, depth: 0 },
        ]);
    });
});
