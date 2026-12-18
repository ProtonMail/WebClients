import type { PublicOf } from '../../../../viewModel/PublicOf';
import { useOptionalViewModel, useViewModel } from '../../../../viewModel/useViewModel';
import type { MenuViewModel } from './viewModels/MenuViewModel';
import type { SearchViewModel } from './viewModels/SearchViewModel';

interface OpenSearchMenu {
    /** A menu shows under the folder pill or +. */
    isOpen: boolean;
    /** The menu whose items the field's arrow keys move through. */
    itemsMenu: PublicOf<MenuViewModel> | undefined;
}

/** The menu open in search, found by checking each menu in turn: only one of them is ever set. */
export const useOpenSearchMenu = (viewModel: PublicOf<SearchViewModel>): OpenSearchMenu => {
    const { folderPill, addFilter } = useViewModel(viewModel);
    const { menu: folderMenu } = useViewModel(folderPill);
    const addFilterState = useOptionalViewModel(addFilter);

    if (folderMenu) {
        return { isOpen: true, itemsMenu: folderMenu };
    }
    if (!addFilterState?.menu) {
        return { isOpen: false, itemsMenu: undefined };
    }
    return {
        isOpen: true,
        itemsMenu:
            addFilterState.dateMenu ?? addFilterState.labelMenu ?? addFilterState.categoryMenu ?? addFilterState.menu,
    };
};
