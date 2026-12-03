import { useCallback, useEffect, useRef } from 'react';

import { c } from 'ttag';
import { useShallow } from 'zustand/react/shallow';

import { DriveExplorer } from '@proton/drive/components/DriveExplorer/DriveExplorer';
import type {
    DriveExplorerA11y,
    DriveExplorerEvents,
    DriveExplorerSelection,
} from '@proton/drive/components/DriveExplorer/types';
import { SortField } from '@proton/drive/modules/sorting';
import { splitNodeUid } from '@proton/drive/sdk';

import EmptyDevices from '../../legacy/components/sections/Devices/EmptyDevices';
import useDriveNavigation from '../../legacy/hooks/drive/useNavigate';
import { useContextMenuStore } from '../../modules/contextMenu';
import { useSelectionStore } from '../../modules/selection';
import { useUserSettings } from '../../modules/userSettings';
import { getDevicesCells, getDevicesGrid } from './DevicesDriveExplorerCells';
import { DevicesItemContextMenu } from './connectedComponents/DevicesItemContextMenu';
import { getDeviceItemAriaLabel } from './deviceItemAriaLabel';
import { useDevicesStore } from './useDevices.store';

interface Props {
    onRename: (deviceUid: string) => void;
    onRemove: (deviceUid: string) => void;
}

export function DevicesBrowser({ onRename, onRemove }: Props) {
    const contextMenuAnchorRef = useRef<HTMLDivElement>(null);
    const contextMenu = useContextMenuStore();

    const { hasEverLoaded, isLoading, sortedItemUids } = useDevicesStore(
        useShallow((state) => ({
            hasEverLoaded: state.hasEverLoaded,
            isLoading: state.isLoading,
            sortedItemUids: state.sortedItemUids,
        }))
    );
    const { layout } = useUserSettings();
    const selectedItemIds = useSelectionStore(useShallow((state) => state.selectedItemIds));
    const selectedItemsUid = Array.from(selectedItemIds);
    const { navigateToLink } = useDriveNavigation();

    useEffect(() => {
        useSelectionStore.getState().setAllItemIds(new Set(sortedItemUids));
    }, [sortedItemUids]);

    const handleClick = useCallback(
        (uid: string) => {
            const device = useDevicesStore.getState().getItem(uid);
            if (!device) {
                return;
            }
            document.getSelection()?.removeAllRanges();
            const { nodeId } = splitNodeUid(device.rootFolderUid);
            navigateToLink(device.shareId, nodeId, false);
        },
        [navigateToLink]
    );

    const isEmpty = hasEverLoaded && !isLoading && sortedItemUids.length === 0;

    if (isEmpty) {
        return <EmptyDevices />;
    }

    const cells = getDevicesCells();
    const grid = getDevicesGrid();
    const sort = { sortBy: SortField.name };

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

    const a11y: DriveExplorerA11y = {
        getItemAriaLabel: ({ uid, index }) =>
            getDeviceItemAriaLabel({ device: useDevicesStore.getState().getItem(uid), index }),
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
            contextMenu.handleContextMenu(event);
        },
        onItemRender: () => {},
    };

    return (
        <>
            <DevicesItemContextMenu
                selectedDevicesUid={selectedItemsUid}
                anchorRef={contextMenuAnchorRef}
                close={contextMenu.close}
                isOpen={contextMenu.isOpen}
                open={contextMenu.open}
                position={contextMenu.position}
                onRename={onRename}
                onRemove={onRemove}
            />
            <DriveExplorer
                hideSelectionHighlight
                itemIds={sortedItemUids}
                layout={layout}
                cells={cells}
                sort={sort}
                grid={grid}
                selection={selection}
                events={events}
                loading={isLoading}
                caption={c('Title').t`Devices`}
                showCheckboxColumn={false}
                contextMenuControls={{
                    isOpen: contextMenu.isOpen,
                    showContextMenu: contextMenu.handleContextMenu,
                    close: contextMenu.close,
                }}
                a11y={a11y}
            />
        </>
    );
}
