import { fireEvent, render, screen } from '@testing-library/react';

import { SORT_DIRECTION } from '@proton/shared/lib/constants';
import { LayoutSetting } from '@proton/shared/lib/interfaces/drive/userSettings';

import { SortField, stringComparator } from '../../modules/sorting';
import { DriveExplorer } from './DriveExplorer';
import { SelectionState } from './types';
import type { CellDefinition } from './types';

const nameCell: CellDefinition = {
    id: 'name',
    headerText: 'Name',
    sortField: SortField.name,
    sortConfig: [{ field: SortField.name, comparator: stringComparator }],
    render: (uid) => <span>{uid}</span>,
};

const renderExplorer = (showSelectedCountInHeader?: boolean) => {
    const onSort = vi.fn();
    const clearSelections = vi.fn();
    const selected = new Set(['a']);
    render(
        <DriveExplorer
            itemIds={['a', 'b']}
            layout={LayoutSetting.List}
            cells={[nameCell]}
            selection={{
                selectedItems: selected,
                selectionMethods: {
                    selectionState: SelectionState.SOME,
                    selectItem: vi.fn(),
                    toggleSelectItem: vi.fn(),
                    toggleRange: vi.fn(),
                    toggleAllSelected: vi.fn(),
                    clearSelections,
                    isSelected: (uid) => selected.has(uid),
                },
            }}
            sort={{ sortBy: SortField.name, sortDirection: SORT_DIRECTION.ASC, onSort }}
            showSelectedCountInHeader={showSelectedCountInHeader}
        />
    );
    return { onSort, clearSelections };
};

describe('DriveExplorer showSelectedCountInHeader', () => {
    it('shows "N selected" in place of the columns by default, and does not sort', () => {
        const { onSort } = renderExplorer();
        expect(screen.getByText('1 selected')).toBeInTheDocument();
        expect(screen.queryByText('Name')).not.toBeInTheDocument();

        // The header cell, not the checkbox in it: sorting waits until the selection is cleared.
        fireEvent.click(screen.getAllByRole('columnheader')[0]);

        expect(onSort).not.toHaveBeenCalled();
    });

    it('keeps the selection when the header is clicked, by default too: the header is not empty space', () => {
        const { clearSelections } = renderExplorer();

        fireEvent.click(screen.getAllByRole('columnheader')[0]);

        expect(clearSelections).not.toHaveBeenCalled();
    });

    it('keeps the columns and sorting when turned off', () => {
        const { onSort, clearSelections } = renderExplorer(false);
        expect(screen.queryByText('1 selected')).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('Name'));

        expect(onSort).toHaveBeenCalledWith(
            expect.objectContaining({ sortField: SortField.name, direction: SORT_DIRECTION.DESC })
        );
        // Sorting keeps the selection: a click on a column header is not a click on the list's empty space.
        expect(clearSelections).not.toHaveBeenCalled();
    });
});
