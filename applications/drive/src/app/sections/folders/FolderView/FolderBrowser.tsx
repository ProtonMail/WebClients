import { Fragment, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';

import { useShallow } from 'zustand/react/shallow';

import { DriveImportOngoingStep } from '@proton/activation/src/components/Modals/OAuth/Drive/DriveImportOngoingStep';
import { DriveImportPausedStep } from '@proton/activation/src/components/Modals/OAuth/Drive/DriveImportPausedStep';
import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import { DriveExplorer } from '@proton/drive/components/DriveExplorer/DriveExplorer';
import type {
    DriveExplorerA11y,
    DriveExplorerEvents,
    DriveExplorerSelection,
    DriveExplorerSort,
} from '@proton/drive/components/DriveExplorer/types';
import { useMoveNodes } from '@proton/drive/modules/moveNodes';
import type { MoveNodesItemMap } from '@proton/drive/modules/moveNodes';
import type { SortConfig, SortField } from '@proton/drive/modules/sorting';
import { loadThumbnail } from '@proton/drive/modules/thumbnails';
import { MemberRole, getDrive, splitNodeUid } from '@proton/drive/sdk';
import type { SORT_DIRECTION } from '@proton/shared/lib/constants';
import type { LayoutSetting } from '@proton/shared/lib/interfaces/drive/userSettings';

import { type DriveFolder, useActiveShare } from '../../../legacy/hooks/drive/useActiveShare';
import useDriveNavigation from '../../../legacy/hooks/drive/useNavigate';
import { useContextMenuStore } from '../../../modules/contextMenu';
import { useSelectionStore } from '../../../modules/selection';
import { useDriveDragMove } from '../../../modules/selection/useDriveDragMove';
import { ToolbarRow } from '../../../statelessComponents/ToolbarRow/ToolbarRow';
import { getOpenInDocsInfo, openDocsOrSheetsDocument } from '../../../utils/docs/openInDocs';
import { EmptyDeviceRoot } from '../EmptyFolder/EmptyDeviceRoot';
import { EmptyFolder } from '../EmptyFolder/EmptyFolder';
import { getFolderCells, getFolderGrid } from '../FolderDriveExplorerCells';
import { getFolderItemAriaLabel } from '../folderItemAriaLabel';
import { getSelectedItems } from '../getSelectedItems';
import { FolderContextMenu } from '../menus/FolderContextMenu';
import { FolderItemContextMenu } from '../menus/FolderItemContextMenu';
import { FolderToolbar } from '../menus/FolderToolbar';
import type { FolderViewItem } from '../useFolder.store';
import { useFolderStore } from '../useFolder.store';
import { useFolderActions } from '../useFolderActions';

interface Props {
    activeFolder: DriveFolder;
    layout: LayoutSetting;
    sortedList: FolderViewItem[];
    breadcrumbs?: ReactNode;
    showToolbarOptionsForNoSelection?: boolean;
    onSortChange: (sortField: SortField, direction: SORT_DIRECTION) => Promise<void>;
}

export function FolderBrowser({
    activeFolder,
    layout,
    sortedList,
    breadcrumbs,
    showToolbarOptionsForNoSelection,
    onSortChange,
}: Props) {
    const { shareId, linkId, volumeId } = activeFolder;
    const contextMenuAnchorRef = useRef<HTMLDivElement>(null);
    const contextMenu = useContextMenuStore();
    const { viewportWidth } = useActiveBreakpoint();
    const { navigateToLink, navigateToRoot } = useDriveNavigation();
    const [openedImportingFolderUid, setOpenedImportingFolderUid] = useState<string>();
    const openedImportingFolder = useFolderStore((state) =>
        openedImportingFolderUid ? state.importingFolders.get(openedImportingFolderUid) : undefined
    );
    // Import finished or cancelled --> forget the opened folder so the modal never reopens by itself.
    if (openedImportingFolderUid && !openedImportingFolder) {
        setOpenedImportingFolderUid(undefined);
    }

    const { permissions, isLoading, folder, hasEverLoaded, sortField, sortDirection } = useFolderStore(
        useShallow((state) => ({
            isLoading: state.isLoading,
            permissions: state.permissions,
            folder: state.folder,
            hasEverLoaded: state.hasEverLoaded,
            sortField: state.sortField,
            sortDirection: state.sortDirection,
        }))
    );

    const sortedItemUids = sortedList.map((item) => item.uid);
    const { defaultShareRoot } = useActiveShare();
    // Imports go to My files --> no import rows in computers or other roots.
    const isMyFilesRoot = volumeId === defaultShareRoot.volumeId && linkId === defaultShareRoot.linkId;
    const importRowUids = useFolderStore(
        useShallow((state) => (isMyFilesRoot ? Array.from(state.importingFolders.keys()) : []))
    );

    const selectedItemIds = useSelectionStore(useShallow((state) => state.selectedItemIds));
    const selectedItemIdsArray = Array.from(selectedItemIds);
    const selectedItems = getSelectedItems(sortedList, selectedItemIdsArray);

    const allSortedItems = sortedList.map((item) => ({
        nodeUid: item.uid,
        mimeType: item.mimeType,
        storageSize: item.size,
        name: item.isFile ? item.name : undefined,
    }));

    const { moveNodes } = useMoveNodes(getDrive());

    const isAvailableTarget = useCallback((uid: string) => {
        const item = useFolderStore.getState().items.get(uid);
        return !!item && !item.isFile;
    }, []);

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

    const { getDragMoveControls } = useDriveDragMove(selectedItemIdsArray, {
        isAvailableTarget,
        clearSelections: useSelectionStore.getState().clearSelections,
        onDrop: handleDrop,
        isFile: (uid) => !!useFolderStore.getState().items.get(uid)?.isFile,
    });

    const { actions, uploadFile, uploadFolder, modals } = useFolderActions({
        allSortedItems,
        selectedItems,
        shareId,
        linkId,
        volumeId,
    });

    useEffect(() => {
        useSelectionStore.getState().setAllItemIds(new Set(sortedItemUids));
    }, [sortedItemUids]);

    const canShareSelectedItem =
        selectedItems.length === 1 ? selectedItems[0].effectiveRole === MemberRole.Admin : false;

    // Close context menu when navigating to a different folder
    useEffect(() => {
        useContextMenuStore.getState().close();
    }, [shareId, linkId]);

    const handleClick = useCallback(
        (uid: string) => {
            if (useFolderStore.getState().importingFolders.has(uid)) {
                setOpenedImportingFolderUid(uid);
                return;
            }

            const item = useFolderStore.getState().items.get(uid);
            if (!item) {
                return;
            }
            const { nodeId } = splitNodeUid(uid);
            document.getSelection()?.removeAllRanges();

            const openInDocsInfo = getOpenInDocsInfo(item.mimeType);
            if (openInDocsInfo && openInDocsInfo.isNative) {
                return openDocsOrSheetsDocument({
                    type: openInDocsInfo.type,
                    isNative: openInDocsInfo.isNative,
                    uid: item.uid,
                    openBehavior: 'tab',
                });
            }

            if (item.isFile) {
                actions.showPreviewForNode(item.uid);
            } else {
                navigateToLink(shareId, nodeId, item.isFile);
            }
        },
        [navigateToLink, actions, shareId]
    );

    const handleDriveExplorerSorting = useCallback(
        ({
            sortField,
            direction,
            sortConfig,
        }: {
            sortField: SortField;
            direction: SORT_DIRECTION;
            sortConfig: SortConfig;
        }) => {
            useFolderStore.getState().setSorting({ sortField, direction, sortConfig });
            void onSortChange(sortField, direction);
        },
        [onSortChange]
    );

    const toolbar = (
        <FolderToolbar
            actions={actions}
            uploadFile={uploadFile}
            uploadFolder={uploadFolder}
            showOptionsForNoSelection={showToolbarOptionsForNoSelection}
            canShareSelectedItem={canShareSelectedItem}
        />
    );

    const handleItemRender = useCallback(async (item: FolderViewItem) => {
        if (item.activeRevisionUid) {
            loadThumbnail(getDrive(), {
                nodeUid: item.uid,
                revisionUid: item.activeRevisionUid,
            });
        }
    }, []);

    const isEmpty = hasEverLoaded && !isLoading && !sortedList.length && !importRowUids.length;
    const isNotFound = hasEverLoaded && !isLoading && !folder;

    // Keyed so React keeps the same inputs when an empty folder finishes loading
    // and the view switches from the list to the empty state below. Without the
    // key they sit at a different position in each and are remounted, and a file
    // picked from the toolbar during that switch goes to a detached input and is
    // never uploaded.
    const uploadInputs = (
        <Fragment key="upload-inputs">
            <input
                multiple
                type="file"
                ref={uploadFile.fileInputRef}
                className="hidden"
                onChange={uploadFile.handleFileChange}
            />
            <input
                type="file"
                ref={uploadFolder.folderInputRef}
                className="hidden"
                onChange={uploadFolder.handleFolderChange}
            />
        </Fragment>
    );

    useEffect(
        function handleFolderNotFound() {
            if (isNotFound) {
                navigateToRoot();
            }
        },
        [isNotFound, navigateToRoot]
    );

    if (isEmpty) {
        if (!permissions.canEdit) {
            return (
                <>
                    <ToolbarRow titleArea={breadcrumbs} toolbar={toolbar} />
                    <EmptyDeviceRoot />
                </>
            );
        }
        return (
            <>
                <ToolbarRow titleArea={breadcrumbs} toolbar={toolbar} />
                <EmptyFolder actions={actions} uploadFile={uploadFile} uploadFolder={uploadFolder} />
                {uploadInputs}
                {modals.createFolderModal}
                {modals.createFileModal}
                {modals.sharingModal}
                {modals.fileSharingModal}
            </>
        );
    }

    const cells = getFolderCells({ viewportWidth });
    const grid = getFolderGrid();

    const selectionStore = useSelectionStore.getState();
    const selection: DriveExplorerSelection = {
        selectedItems: selectedItemIds,
        selectionMethods: {
            selectionState: selectionStore.getSelectionState(),
            selectItem: selectionStore.selectItem,
            toggleSelectItem: selectionStore.toggleSelectItem,
            toggleRange: selectionStore.toggleRange,
            toggleAllSelected: selectionStore.toggleAllSelected,
            clearSelections: selectionStore.clearSelections,
            isSelected: selectionStore.isSelected,
        },
    };

    const events: DriveExplorerEvents = {
        onItemClick: () => {
            if (contextMenu.isOpen) {
                contextMenu.close();
            }
        },
        onItemDoubleClick: (uid) => {
            void handleClick(uid);
        },
        onItemContextMenu: (_uid, event) => {
            contextMenu.handleContextMenu(event, 'item');
        },
        onItemRender: (uid) => {
            const item = useFolderStore.getState().items.get(uid);
            if (item) {
                void handleItemRender(item);
            }
        },
        onViewContextMenu: (event) => {
            contextMenu.handleContextMenu(event, 'view');
        },
    };

    const sort: DriveExplorerSort = {
        sortBy: sortField,
        sortDirection,
        onSort: handleDriveExplorerSorting,
    };

    // Import rows are placeholders, not nodes --> no selection, drag or menu.
    const isNode = (uid: string) => !useFolderStore.getState().importingFolders.has(uid);

    const a11y: DriveExplorerA11y = {
        getItemAriaLabel: ({ uid, isSelected, index }) =>
            useFolderStore.getState().importingFolders.get(uid)?.name ??
            getFolderItemAriaLabel({ item: useFolderStore.getState().items.get(uid), isSelected, index }),
    };

    return (
        <>
            <ToolbarRow titleArea={breadcrumbs} toolbar={toolbar} />
            <FolderContextMenu
                anchorRef={contextMenuAnchorRef}
                close={contextMenu.close}
                isOpen={contextMenu.isOpen && contextMenu.type === 'view'}
                open={contextMenu.open}
                position={contextMenu.position}
                actions={actions}
                uploadFile={uploadFile}
                uploadFolder={uploadFolder}
            />
            <FolderItemContextMenu
                volumeId={volumeId}
                shareId={shareId}
                linkId={linkId}
                selectedItems={selectedItems}
                anchorRef={contextMenuAnchorRef}
                close={contextMenu.close}
                isOpen={contextMenu.isOpen && contextMenu.type === 'item'}
                open={contextMenu.open}
                position={contextMenu.position}
                actions={actions}
                canShareSelectedItem={canShareSelectedItem}
            />
            <DriveExplorer
                itemIds={[...importRowUids, ...sortedItemUids]}
                layout={layout}
                cells={cells}
                grid={grid}
                selection={selection}
                events={events}
                sort={sort}
                loading={isLoading}
                caption={folder?.name}
                getDragMoveControls={getDragMoveControls}
                contextMenuControls={{
                    isOpen: contextMenu.isOpen,
                    showContextMenu: contextMenu.handleContextMenu,
                    close: contextMenu.close,
                }}
                conditions={{ isDraggable: isNode, isSelectable: isNode, hasContextMenu: isNode }}
                a11y={a11y}
            />
            {uploadInputs}
            {modals.previewModal}
            {modals.renameModal}
            {modals.moveItemsModal}
            {modals.copyModal}
            {modals.createFileModal}
            {modals.createFolderModal}
            {modals.detailsModal}
            {modals.filesDetailsModal}
            {modals.revisionsModal}
            {modals.sharingModal}
            {modals.fileSharingModal}
            {modals.reportAbuseModal}
            {openedImportingFolder &&
                (openedImportingFolder.pausedImport ? (
                    <DriveImportPausedStep
                        importer={openedImportingFolder.pausedImport.importer}
                        errorCode={openedImportingFolder.pausedImport.errorCode}
                        onClose={() => setOpenedImportingFolderUid(undefined)}
                    />
                ) : (
                    <DriveImportOngoingStep
                        importedBytes={openedImportingFolder.importedBytes}
                        onClose={() => setOpenedImportingFolderUid(undefined)}
                    />
                ))}
        </>
    );
}
