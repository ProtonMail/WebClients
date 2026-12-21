const cancelledFolderUids = new Set<string>();

export const cancelFolderIndexing = (folderUid: string) => {
    cancelledFolderUids.add(folderUid);
};

export const cancelFolderIndexingForSpace = (folderUids: string[]) => {
    for (const folderUid of folderUids) {
        cancelledFolderUids.add(folderUid);
    }
};

export const clearFolderIndexingCancellation = (folderUid: string) => {
    cancelledFolderUids.delete(folderUid);
};

export const isFolderIndexingCancelled = (folderUid: string) => cancelledFolderUids.has(folderUid);
