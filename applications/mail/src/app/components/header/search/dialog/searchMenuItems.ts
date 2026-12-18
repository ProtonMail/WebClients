import type { RefObject } from 'react';
import { useEffect } from 'react';

/** Menus never take the focus: the field keeps it and points at the highlighted item with aria-activedescendant. */
export const getMenuItemID = (menuID: string, index: number) => {
    return `${menuID}-item-${index}`;
};

/** Keeps the highlighted item visible when the keyboard moves the highlight through a menu that scrolls. */
export const useScrollHighlightedIntoView = (
    menuRef: RefObject<HTMLElement | null>,
    menuID: string,
    highlightedIndex: number
) => {
    useEffect(() => {
        const item = menuRef.current?.querySelector(`#${CSS.escape(getMenuItemID(menuID, highlightedIndex))}`);
        item?.scrollIntoView({ block: 'nearest' });
    }, [menuRef, menuID, highlightedIndex]);
};
