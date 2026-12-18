/** What has a menu under it, the folder pill or +: search sends the keys to the one whose menu is open. */
export interface SearchMenuOwner {
    closeMenu(): void;
    highlightNext(): void;
    highlightPrevious(): void;
    pickHighlighted(): void;
}

/** What a menu owner asks of the search it is part of. */
export interface SearchMenuParent {
    /** Opens search if it's closed, and closes any other menu. Returns false when search can't open yet. */
    menuOpening: (owner: SearchMenuOwner) => boolean;
    menuClosed: (owner: SearchMenuOwner) => void;
    requestFieldFocus: () => void;
}
