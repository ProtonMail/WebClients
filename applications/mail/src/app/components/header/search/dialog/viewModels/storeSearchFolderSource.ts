import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import { hasBit } from '@proton/shared/lib/helpers/bitset';
import { buildTreeview } from '@proton/shared/lib/helpers/folder';
import type { Folder, FolderWithSubFolders } from '@proton/shared/lib/interfaces/Folder';
import type { MailSettings } from '@proton/shared/lib/interfaces/MailSettings';
import { SHOW_MOVED } from '@proton/shared/lib/mail/mailSettings';

import { getStandardFolders } from '../../../../../helpers/labels';
import type { SearchFolder, SearchFolderSource, StandardSearchFolder } from './searchDialogSources';

export interface FolderStoreState {
    folders: Folder[] | undefined;
    mailSettings: MailSettings;
}

const getStandardFolderID = (folder: StandardSearchFolder, { ShowMoved }: MailSettings): MAILBOX_LABEL_IDS => {
    switch (folder) {
        case 'allMail':
            return MAILBOX_LABEL_IDS.ALL_MAIL;
        case 'inbox':
            return MAILBOX_LABEL_IDS.INBOX;
        case 'sent':
            return hasBit(ShowMoved, SHOW_MOVED.SENT) ? MAILBOX_LABEL_IDS.ALL_SENT : MAILBOX_LABEL_IDS.SENT;
        case 'drafts':
            return hasBit(ShowMoved, SHOW_MOVED.DRAFTS) ? MAILBOX_LABEL_IDS.ALL_DRAFTS : MAILBOX_LABEL_IDS.DRAFTS;
        case 'starred':
            return MAILBOX_LABEL_IDS.STARRED;
        case 'archive':
            return MAILBOX_LABEL_IDS.ARCHIVE;
    }
};

const flattenFolderTree = (folders: FolderWithSubFolders[], depth = 0): SearchFolder[] => {
    return folders.flatMap((folder) => {
        return [
            { id: folder.ID, name: folder.Name, isCustom: true, depth },
            ...flattenFolderTree(folder.subfolders ?? [], depth + 1),
        ];
    });
};

/** Reads the folders and mail settings of the store each time, so the menu always lists the current ones. */
export const createStoreSearchFolderSource = (getState: () => FolderStoreState): SearchFolderSource => {
    return {
        getStandardFolder: (folder) => {
            const id = getStandardFolderID(folder, getState().mailSettings);
            return { id, name: getStandardFolders()[id].name, isCustom: false, depth: 0 };
        },
        getCustomFolders: () => {
            return flattenFolderTree(buildTreeview(getState().folders));
        },
        getFolder: (id) => {
            const standardFolder = getStandardFolders()[id];
            if (standardFolder) {
                return { id, name: standardFolder.name, isCustom: false, depth: 0 };
            }
            const customFolder = getState().folders?.find(({ ID }) => {
                return ID === id;
            });
            return customFolder && { id, name: customFolder.Name, isCustom: true, depth: 0 };
        },
    };
};
