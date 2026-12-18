import type { SearchFolder, SearchFolderSource, StandardSearchFolder } from './searchDialogSources';

const STANDARD_FOLDERS: Record<StandardSearchFolder, SearchFolder> = {
    allMail: { id: '5', name: 'All mail', isCustom: false, depth: 0 },
    inbox: { id: '0', name: 'Inbox', isCustom: false, depth: 0 },
    sent: { id: '7', name: 'Sent', isCustom: false, depth: 0 },
    drafts: { id: '8', name: 'Drafts', isCustom: false, depth: 0 },
    starred: { id: '10', name: 'Starred', isCustom: false, depth: 0 },
    archive: { id: '6', name: 'Archive', isCustom: false, depth: 0 },
};

export const createFolderSource = (customFolders: SearchFolder[] = []): SearchFolderSource => {
    return {
        getStandardFolder: (folder) => {
            return STANDARD_FOLDERS[folder];
        },
        getCustomFolders: () => {
            return customFolders;
        },
        getFolder: (id) => {
            return [...Object.values(STANDARD_FOLDERS), ...customFolders].find((folder) => {
                return folder.id === id;
            });
        },
    };
};

export const customFolder = (id: string, name: string, depth = 0): SearchFolder => {
    return { id, name, isCustom: true, depth };
};
