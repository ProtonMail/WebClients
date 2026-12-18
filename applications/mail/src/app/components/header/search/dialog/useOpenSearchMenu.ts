import type { PublicOf } from '../../../../viewModel/PublicOf';
import { useOptionalViewModel, useViewModel } from '../../../../viewModel/useViewModel';
import type { MenuViewModel } from './viewModels/MenuViewModel';
import type { SearchViewModel } from './viewModels/SearchViewModel';

interface OpenSearchMenu {
    /** A menu shows under the folder pill or +. */
    isOpen: boolean;
    /** The menu whose items the field's arrow keys move through, unless the date range picker shows instead. */
    itemsMenu: PublicOf<MenuViewModel> | undefined;
}

/** The menu open in search, found by checking each menu in turn: only one of them is ever set. */
export const useOpenSearchMenu = (viewModel: PublicOf<SearchViewModel>): OpenSearchMenu => {
    const { folderPill, addFilter } = useViewModel(viewModel);
    const { menu: folderMenu } = useViewModel(folderPill);
    const addFilterState = useOptionalViewModel(addFilter);
    const dateMenuState = useOptionalViewModel(addFilterState?.dateMenu);

    if (folderMenu) {
        return { isOpen: true, itemsMenu: folderMenu };
    }
    if (!addFilterState?.menu) {
        return { isOpen: false, itemsMenu: undefined };
    }
    if (dateMenuState) {
        return { isOpen: true, itemsMenu: dateMenuState.picker ? undefined : dateMenuState.menu };
    }
    return {
        isOpen: true,
        itemsMenu: addFilterState.labelMenu ?? addFilterState.categoryMenu ?? addFilterState.menu,
    };
};
