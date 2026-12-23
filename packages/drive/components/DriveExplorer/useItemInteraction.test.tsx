import { act, fireEvent, render, screen } from '@testing-library/react';

import { SelectionState } from './types';
import type { DriveExplorerConditions, DriveExplorerEvents, DriveExplorerSelection } from './types';
import { useItemInteraction } from './useItemInteraction';

const ITEM_ID = 'vol-1~node-1';

const buildSelection = (): DriveExplorerSelection => ({
    selectedItems: new Set<string>(),
    selectionMethods: {
        selectionState: SelectionState.NONE,
        selectItem: vi.fn(),
        toggleSelectItem: vi.fn(),
        toggleRange: vi.fn(),
        toggleAllSelected: vi.fn(),
        clearSelections: vi.fn(),
        isSelected: () => false,
    },
});

// Mirrors how the row and grid wire the hook onto ItemA11yActivator, so the test
// drives real DOM events through the same handlers the app uses.
const Activator = ({
    events,
    conditions,
    selection,
    isSelected = false,
    isMultiSelectionDisabled,
}: {
    events: DriveExplorerEvents;
    conditions: DriveExplorerConditions;
    selection: DriveExplorerSelection;
    isSelected?: boolean;
    isMultiSelectionDisabled?: boolean;
}) => {
    const {
        handleMouseDown,
        handleClick,
        handleDoubleClick,
        handleTouchStart,
        handleTouchMove,
        handleTouchCancel,
        handleTouchEnd,
        handleKeyDown,
    } = useItemInteraction({
        itemId: ITEM_ID,
        isSelected,
        selection,
        events,
        conditions,
        isMultiSelectionDisabled,
    });

    return (
        <button
            type="button"
            aria-label="item"
            data-testid="activator"
            onMouseDown={handleMouseDown}
            onClick={handleClick}
            onDoubleClick={handleDoubleClick}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchCancel={handleTouchCancel}
            onTouchEnd={handleTouchEnd}
            onKeyDown={handleKeyDown}
        />
    );
};

const renderActivator = (
    conditions: DriveExplorerConditions = {
        isDraggable: () => true,
        isDoubleClickable: () => true,
        isSelectable: () => true,
        hasContextMenu: () => true,
    },
    options: { isSelected?: boolean; isMultiSelectionDisabled?: boolean } = {}
) => {
    const onItemDoubleClick = vi.fn();
    const selection = buildSelection();
    const { unmount } = render(
        <Activator events={{ onItemDoubleClick }} conditions={conditions} selection={selection} {...options} />
    );
    return { onItemDoubleClick, selection, unmount, activator: screen.getByTestId('activator') };
};

const tap = (
    activator: HTMLElement,
    { x = 20, y = 20, moveTo }: { x?: number; y?: number; moveTo?: [number, number] } = {}
) => {
    fireEvent.touchStart(activator, { changedTouches: [{ clientX: x, clientY: y }] });
    if (moveTo) {
        fireEvent.touchMove(activator, { changedTouches: [{ clientX: moveTo[0], clientY: moveTo[1] }] });
    }
    fireEvent.touchEnd(activator, {
        changedTouches: [{ clientX: moveTo ? moveTo[0] : x, clientY: moveTo ? moveTo[1] : y }],
    });
};

describe('useItemInteraction touch handling', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('opens the item on a double tap', () => {
        const { onItemDoubleClick, activator } = renderActivator();

        tap(activator);
        tap(activator);

        expect(onItemDoubleClick).toHaveBeenCalledTimes(1);
        expect(onItemDoubleClick).toHaveBeenCalledWith(ITEM_ID, expect.anything());
    });

    it('does not open the item on a single tap', () => {
        const { onItemDoubleClick, activator } = renderActivator();

        tap(activator);
        vi.advanceTimersByTime(1000);

        expect(onItemDoubleClick).not.toHaveBeenCalled();
    });

    it('does not open the item when the two taps are too far apart in time', () => {
        const { onItemDoubleClick, activator } = renderActivator();

        tap(activator);
        vi.advanceTimersByTime(600);
        tap(activator);

        expect(onItemDoubleClick).not.toHaveBeenCalled();
    });

    it('tolerates the small drift of a real tap', () => {
        const { onItemDoubleClick, activator } = renderActivator();

        tap(activator, { moveTo: [24, 23] });
        tap(activator, { moveTo: [26, 21] });

        expect(onItemDoubleClick).toHaveBeenCalledTimes(1);
    });

    it('ignores a touch that moved away from where it started (scrolling)', () => {
        const { onItemDoubleClick, activator } = renderActivator();

        tap(activator, { moveTo: [20, 120] });
        tap(activator, { moveTo: [20, 220] });

        expect(onItemDoubleClick).not.toHaveBeenCalled();
    });

    it('drops a pending first tap when the next touch turns into a scroll', () => {
        const { onItemDoubleClick, activator } = renderActivator();

        tap(activator);
        tap(activator, { moveTo: [20, 200] });
        tap(activator);

        expect(onItemDoubleClick).not.toHaveBeenCalled();
    });

    it('ignores a cancelled touch', () => {
        const { onItemDoubleClick, activator } = renderActivator();

        tap(activator);
        fireEvent.touchStart(activator, { changedTouches: [{ clientX: 20, clientY: 20 }] });
        fireEvent.touchCancel(activator, { changedTouches: [{ clientX: 20, clientY: 20 }] });
        fireEvent.touchEnd(activator, { changedTouches: [{ clientX: 20, clientY: 20 }] });

        expect(onItemDoubleClick).not.toHaveBeenCalled();
    });

    it('does not open the item twice when the browser also synthesizes a dblclick', () => {
        const { onItemDoubleClick, activator } = renderActivator();

        tap(activator);
        tap(activator);
        fireEvent.doubleClick(activator);

        expect(onItemDoubleClick).toHaveBeenCalledTimes(1);
    });

    it('accepts a mouse double click again once the touch guard has expired', () => {
        const { onItemDoubleClick, activator } = renderActivator();

        tap(activator);
        tap(activator);
        vi.advanceTimersByTime(500);
        fireEvent.doubleClick(activator);

        expect(onItemDoubleClick).toHaveBeenCalledTimes(2);
    });

    it('does not open items that are not double clickable', () => {
        const { onItemDoubleClick, activator } = renderActivator({
            isDraggable: () => true,
            isDoubleClickable: () => false,
            isSelectable: () => true,
            hasContextMenu: () => true,
        });

        tap(activator);
        tap(activator);
        fireEvent.doubleClick(activator);

        expect(onItemDoubleClick).not.toHaveBeenCalled();
    });
});

describe('useItemInteraction mouse selection', () => {
    // A real click is a mousedown, a mouseup, then a click.
    const mouseClick = (activator: HTMLElement, modifiers: MouseEventInit = {}) => {
        fireEvent.mouseDown(activator, modifiers);
        fireEvent.mouseUp(activator, modifiers);
        fireEvent.click(activator, modifiers);
    };

    it('selects the item on mousedown and again on the click of a plain click', () => {
        const { activator, selection } = renderActivator();

        mouseClick(activator);

        expect(selection.selectionMethods.selectItem).toHaveBeenCalledTimes(2);
        expect(selection.selectionMethods.toggleSelectItem).not.toHaveBeenCalled();
    });

    it.each([
        ['Ctrl', { ctrlKey: true }],
        ['Meta', { metaKey: true }],
    ])('toggles the item once on a %s + click', (_, modifiers) => {
        const { activator, selection } = renderActivator();

        mouseClick(activator, modifiers);

        expect(selection.selectionMethods.toggleSelectItem).toHaveBeenCalledTimes(1);
        expect(selection.selectionMethods.selectItem).not.toHaveBeenCalled();
    });

    it('does not select on the second click of a double click', () => {
        const { activator, selection } = renderActivator();

        mouseClick(activator, { detail: 2 });

        expect(selection.selectionMethods.selectItem).not.toHaveBeenCalled();
    });

    it('still toggles on the second click of a Ctrl + double click', () => {
        const { activator, selection } = renderActivator();

        mouseClick(activator, { ctrlKey: true, detail: 2 });

        expect(selection.selectionMethods.toggleSelectItem).toHaveBeenCalledTimes(1);
    });

    it('toggles again on the next Ctrl + click', () => {
        const { activator, selection } = renderActivator();

        mouseClick(activator, { ctrlKey: true });
        mouseClick(activator, { ctrlKey: true });

        expect(selection.selectionMethods.toggleSelectItem).toHaveBeenCalledTimes(2);
    });

    it('selects on a plain click that follows a Ctrl + mousedown released without a click', () => {
        vi.useFakeTimers();
        try {
            const { activator, selection } = renderActivator();

            fireEvent.mouseDown(activator, { ctrlKey: true });
            fireEvent.mouseUp(document.body);
            act(() => {
                vi.runAllTimers();
            });
            fireEvent.click(activator);

            expect(selection.selectionMethods.toggleSelectItem).toHaveBeenCalledTimes(1);
            expect(selection.selectionMethods.selectItem).toHaveBeenCalledTimes(1);
        } finally {
            vi.useRealTimers();
        }
    });

    it('does not let the timer of an earlier Ctrl + mouseup clear the flag of the next Ctrl + click', () => {
        vi.useFakeTimers();
        try {
            const { activator, selection } = renderActivator();

            fireEvent.mouseDown(activator, { ctrlKey: true });
            fireEvent.mouseUp(activator, { ctrlKey: true });
            // The timer has not run yet when the second press arrives.
            fireEvent.click(activator, { ctrlKey: true });
            fireEvent.mouseDown(activator, { ctrlKey: true });
            act(() => {
                vi.runAllTimers();
            });
            fireEvent.click(activator, { ctrlKey: true });

            expect(selection.selectionMethods.toggleSelectItem).toHaveBeenCalledTimes(2);
        } finally {
            vi.useRealTimers();
        }
    });

    it('stops watching the mouseup when the row unmounts', () => {
        const removeSpy = vi.spyOn(document, 'removeEventListener');
        const { activator, unmount } = renderActivator();

        fireEvent.mouseDown(activator, { ctrlKey: true });
        unmount();

        expect(removeSpy).toHaveBeenCalledWith('mouseup', expect.any(Function), { capture: true });
        removeSpy.mockRestore();
    });

    it('still selects a range on a Shift + click', () => {
        const { activator, selection } = renderActivator();

        mouseClick(activator, { shiftKey: true });

        expect(selection.selectionMethods.toggleRange).toHaveBeenCalled();
        expect(selection.selectionMethods.toggleSelectItem).not.toHaveBeenCalled();
    });

    describe('with multi-selection disabled', () => {
        it.each([
            ['Ctrl', { ctrlKey: true }],
            ['Meta', { metaKey: true }],
            ['Shift', { shiftKey: true }],
        ])('selects only the clicked item on a %s + click', (_, modifiers) => {
            const { activator, selection } = renderActivator(undefined, { isMultiSelectionDisabled: true });

            mouseClick(activator, modifiers);

            expect(selection.selectionMethods.selectItem).toHaveBeenCalledWith(ITEM_ID);
            expect(selection.selectionMethods.toggleSelectItem).not.toHaveBeenCalled();
            expect(selection.selectionMethods.toggleRange).not.toHaveBeenCalled();
        });

        it('selects only the focused item on Space', () => {
            const { activator, selection } = renderActivator(undefined, { isMultiSelectionDisabled: true });

            fireEvent.keyDown(activator, { key: ' ' });

            expect(selection.selectionMethods.selectItem).toHaveBeenCalledWith(ITEM_ID);
            expect(selection.selectionMethods.toggleSelectItem).not.toHaveBeenCalled();
        });

        it('clears the selection on Space when the item is already selected', () => {
            const { activator, selection } = renderActivator(undefined, {
                isMultiSelectionDisabled: true,
                isSelected: true,
            });

            fireEvent.keyDown(activator, { key: ' ' });

            expect(selection.selectionMethods.clearSelections).toHaveBeenCalledTimes(1);
            expect(selection.selectionMethods.selectItem).not.toHaveBeenCalled();
            expect(selection.selectionMethods.toggleSelectItem).not.toHaveBeenCalled();
        });
    });
});
