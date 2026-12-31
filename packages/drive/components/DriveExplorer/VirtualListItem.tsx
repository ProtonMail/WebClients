import type { VirtualItem } from '@tanstack/react-virtual';

import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';

import { DriveExplorerRow } from './DriveExplorerRow';
import type {
    CellDefinition,
    ContextMenuControls,
    DragMoveControls,
    DriveExplorerA11y,
    DriveExplorerConditions,
    DriveExplorerEvents,
    DriveExplorerSelection,
} from './types';

interface VirtualListItemProps {
    virtualItem: VirtualItem;
    minItemHeightRem: number;
    itemId: string | undefined;
    cells: CellDefinition[];
    loading?: boolean;
    totalItemCount: number;
    conditions: DriveExplorerConditions;
    selection: DriveExplorerSelection;
    events?: DriveExplorerEvents;
    onObserve: (element: HTMLElement | null, uid: string) => void;
    measureElement?: (element: HTMLElement | null) => void;
    getDragMoveControls?: (uid: string) => DragMoveControls;
    isMultiSelectionDisabled?: boolean;
    showCheckboxColumn?: boolean;
    hideSelectionHighlight?: boolean;
    contextMenuControls?: ContextMenuControls;
    a11y: DriveExplorerA11y;
}

export function VirtualListItem({
    virtualItem,
    minItemHeightRem,
    itemId,
    cells,
    loading = false,
    totalItemCount,
    conditions,
    selection,
    events,
    onObserve,
    measureElement,
    getDragMoveControls,
    isMultiSelectionDisabled,
    showCheckboxColumn,
    hideSelectionHighlight,
    contextMenuControls,
    a11y,
}: VirtualListItemProps) {
    const isLoadingRow = loading && virtualItem.index === totalItemCount;

    if (isLoadingRow) {
        return (
            <tr
                className="absolute top-0 left-0 w-full h-custom"
                key="loading"
                style={{
                    transform: `translateY(${virtualItem.start}px)`,
                    '--h-custom': `${virtualItem.size}px`,
                }}
            >
                <td
                    colSpan={cells.length}
                    className="flex w-full text-lg justify-center items-center m-0 h-full text-center"
                    aria-busy="true"
                >
                    <CircleLoader />
                </td>
            </tr>
        );
    }

    if (!itemId) {
        return null;
    }

    return (
        <DriveExplorerRow
            className="absolute top-0 left-0 w-full min-h-custom"
            key={itemId}
            itemId={itemId}
            index={virtualItem.index}
            cells={cells}
            style={{
                transform: `translateY(${virtualItem.start}px)`,
                '--min-h-custom': `${minItemHeightRem}rem`,
            }}
            conditions={conditions}
            selection={selection}
            events={events}
            onObserve={onObserve}
            measureElement={measureElement}
            dragMoveControls={itemId ? getDragMoveControls?.(itemId) : undefined}
            isMultiSelectionDisabled={isMultiSelectionDisabled}
            showCheckboxColumn={showCheckboxColumn}
            hideSelectionHighlight={hideSelectionHighlight}
            contextMenuControls={contextMenuControls}
            a11y={a11y}
        />
    );
}
