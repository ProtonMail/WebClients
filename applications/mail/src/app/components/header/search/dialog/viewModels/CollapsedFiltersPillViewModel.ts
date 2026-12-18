import { c, msgid } from 'ttag';

import type { PillState } from './PillViewModel';
import { PillViewModel } from './PillViewModel';
import type { SearchFolder } from './searchDialogSources';
import type { SearchFilter } from './searchFilters';
import { getSearchFilterLabel } from './searchFilters';

/** From this many filters, the closed box shows one "N filters" pill in place of the folder and filter pills. */
export const COLLAPSED_FILTERS_MIN = 2;

export interface CollapsedFiltersPillState extends PillState {
    /** What the pill stands for, one line each: the folder, then each filter. */
    details: readonly string[];
}

interface Options {
    folder: SearchFolder;
    filters: readonly SearchFilter[];
    /** The pill's ×, which removes every filter. */
    onRemove: () => void;
    /** Clicking the pill opens search, like the rest of the box. */
    onOpen: () => void;
}

/** The closed box's "N filters" pill, so the words stay visible. */
export class CollapsedFiltersPillViewModel extends PillViewModel<CollapsedFiltersPillState> {
    private readonly onOpen: () => void;

    constructor({ folder, filters, onRemove, onOpen }: Options) {
        const count = filters.length;
        // translator: A search pill standing for several search filters, e.g. "3 filters"
        const text = c('Search filter').ngettext(msgid`${count} filter`, `${count} filters`, count);
        super(
            { id: 'filters', icon: 'sliders', text: { value: text }, label: text, onRemove },
            {
                details: [
                    folder.name,
                    ...filters.map((filter) => {
                        return getSearchFilterLabel(filter);
                    }),
                ],
            }
        );
        this.onOpen = onOpen;
    }

    open() {
        this.onOpen();
    }
}
