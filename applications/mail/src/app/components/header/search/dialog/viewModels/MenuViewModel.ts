import { ViewModel } from '../../../../../viewModel/ViewModel';
import type { SearchIcon } from './searchIcons';

/** One row of a menu. */
export interface MenuItem {
    id: string;
    label: string;
    icon?: SearchIcon;
    /** How deep the item sits in a tree, such as a subfolder, 0 at the top. */
    depth?: number;
    /** Set when the items are one choice among others: true on the current one. */
    checked?: boolean;
    /** Picking it opens another menu, shown with ›, rather than choosing it. */
    opensMenu?: boolean;
    /** Starts a group of items, set apart from the ones above by a separator, or by its heading. */
    startsGroup?: { heading?: string };
}

interface MenuState {
    items: readonly MenuItem[];
    highlightedIndex: number;
}

interface Options {
    items: readonly MenuItem[];
    /** The item highlighted when the menu opens, the first one by default. */
    highlightedIndex?: number;
    /** What picking the item at this index does, which the view model that made the menu decides. */
    onPick: (index: number) => void;
}

/**
 * A menu whose highlight the field moves with the arrow keys and picks with Enter, while keeping the focus. The view
 * model that makes it knows what its items stand for.
 */
export class MenuViewModel extends ViewModel<MenuState> {
    private readonly onPick: (index: number) => void;

    constructor({ items, highlightedIndex = 0, onPick }: Options) {
        super({ items, highlightedIndex: Math.max(0, Math.min(highlightedIndex, items.length - 1)) });
        this.onPick = onPick;
    }

    highlight(index: number) {
        if (index < 0 || index >= this.state.items.length || index === this.state.highlightedIndex) {
            return;
        }
        this.update({ highlightedIndex: index });
    }

    highlightNext() {
        this.highlight(this.state.highlightedIndex + 1);
    }

    highlightPrevious() {
        this.highlight(this.state.highlightedIndex - 1);
    }

    pick(index: number) {
        if (index >= 0 && index < this.state.items.length) {
            this.onPick(index);
        }
    }

    pickHighlighted() {
        this.pick(this.state.highlightedIndex);
    }
}
