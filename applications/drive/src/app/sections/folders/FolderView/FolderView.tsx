import { useCallback, useEffect } from 'react';

import { useShallow } from 'zustand/react/shallow';

import { selectOngoingDriveImports } from '@proton/activation/src/logic/importers/importers.selectors';
import { useEasySwitchSelector } from '@proton/activation/src/logic/store';
import { Loader } from '@proton/atoms/Loader/Loader';
import useAppTitle from '@proton/components/hooks/useAppTitle';
import { type MoveNodesItemMap, useMoveNodes } from '@proton/drive/modules/moveNodes';
import { SortField } from '@proton/drive/modules/sorting';
import { uploadManager } from '@proton/drive/modules/upload';
import { generateNodeUid, getDrive, splitNodeUid } from '@proton/drive/sdk';
import type { SORT_DIRECTION } from '@proton/shared/lib/constants';

import { useUserSettings } from '../../../legacy/store';
import { useDriveDragMove } from '../../../modules/selection/useDriveDragMove';
import { SortField as StoredSortField } from '../../../modules/userSettings/type';
import { UploadDragDrop } from '../../../statelessComponents/UploadDragDrop/UploadDragDrop';
import { FolderViewBreadcrumbs } from '../FolderViewBreadcrumbs';
import { getFolderSortConfig } from '../folder.sorting';
import { getImportingFolders } from '../getImportingFolders';
import { useFolder } from '../useFolder';
import { useFolderStore } from '../useFolder.store';
import { FolderBrowser } from './FolderBrowser';

interface FolderViewProps {
    shareId: string;
    nodeUid: string | undefined;
}

const STORED_SORT_FIELD_TO_SORT_FIELD = {
    fileModifyTime: SortField.modificationTime,
    name: SortField.name,
    size: SortField.size,
};

export function FolderView({ shareId, nodeUid }: FolderViewProps) {
    const { load } = useFolder();

    const { isRootFolder, folderName, permissions, sortedItemUids } = useFolderStore(
        useShallow((state) => ({
            isRootFolder: state.folder?.isRoot,
            folderName: state.folder?.name,
            permissions: state.permissions,
            sortedItemUids: state.sortedItemUids,
        }))
    );

    useAppTitle(!isRootFolder ? folderName : undefined);

    const ongoingDriveImports = useEasySwitchSelector(selectOngoingDriveImports);
    useEffect(() => {
        useFolderStore.getState().setImportingFolders(getImportingFolders(ongoingDriveImports));
    }, [ongoingDriveImports]);

    const { layout, sort, changeSort } = useUserSettings();
    // Initialize folder sort from user settings on first mount
    useEffect(() => {
        const convertedSortField = STORED_SORT_FIELD_TO_SORT_FIELD[sort.sortField] ?? SortField.modificationTime;
        useFolderStore.getState().setSorting({
            sortField: convertedSortField,
            direction: sort.sortOrder,
            sortConfig: getFolderSortConfig(convertedSortField),
        });
    }, [sort.sortField, sort.sortOrder]);

    useEffect(() => {
        const ac = new AbortController();
        if (nodeUid) {
            void load(nodeUid, shareId, ac.signal);
        }
        return () => {
            ac.abort();
        };
    }, [shareId, nodeUid, load]);

    const { moveNodes } = useMoveNodes(getDrive());
    const handleDrop = useCallback(
        (itemUids: string[], newParentUid: string) => {
            const itemMap = itemUids.reduce<MoveNodesItemMap>((acc, uid) => {
                const item = useFolderStore.getState().items.get(uid);
                if (!item || !item.parentUid) {
                    return acc;
                }
                return { ...acc, [uid]: { name: item.name, parentUid: item.parentUid } };
            }, {});
            void moveNodes(itemMap, newParentUid);
        },
        [moveNodes]
    );
    // TODO: Improve this helper, maybe by creating a new helper
    const { getHandleItemDrop } = useDriveDragMove([], {
        isAvailableTarget: (uid) => !useFolderStore.getState().items.get(uid)?.isFile,
        clearSelections: () => {},
        onDrop: handleDrop,
    });
    const breadcrumbs = nodeUid && <FolderViewBreadcrumbs createHandleItemDrop={getHandleItemDrop} nodeUid={nodeUid} />;

    const splitedNodeUid = nodeUid ? splitNodeUid(nodeUid) : undefined;

    const sortedItems = sortedItemUids.map((uid) => useFolderStore.getState().items.get(uid)).filter((item) => !!item);

    if (!splitedNodeUid) {
        return <Loader size="medium" className="absolute inset-center" />;
    }

    const activeFolder = { volumeId: splitedNodeUid.volumeId, shareId, linkId: splitedNodeUid.nodeId };

    function handleSortChange(sortField: SortField, direction: SORT_DIRECTION) {
        let convertedSortField: StoredSortField = StoredSortField.fileModifyTime;
        if (sortField === SortField.name) {
            convertedSortField = StoredSortField.name;
        } else if (sortField === SortField.size) {
            convertedSortField = StoredSortField.size;
        }
        return changeSort({ sortField: convertedSortField, sortOrder: direction });
    }

    function handleFilesDrop(dataTransfer: DataTransfer) {
        void uploadManager.upload(dataTransfer, generateNodeUid(activeFolder.volumeId, activeFolder.linkId));
    }

    const folderBrowser = (
        <FolderBrowser
            activeFolder={activeFolder}
            layout={layout}
            sortedList={sortedItems}
            breadcrumbs={breadcrumbs}
            onSortChange={handleSortChange}
        />
    );

    return (
        <>
            {permissions.canEdit ? (
                <UploadDragDrop
                    className="flex flex-column flex-nowrap flex-1"
                    disabled={!permissions.canEdit}
                    onDrop={handleFilesDrop}
                >
                    {folderBrowser}
                </UploadDragDrop>
            ) : (
                folderBrowser
            )}
        </>
    );
}
