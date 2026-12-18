import type { MouseEvent } from 'react';

import { IcChevronUpDown } from '@proton/icons/icons/IcChevronUpDown';
import clsx from '@proton/utils/clsx';

import type { PublicOf } from '../../../../viewModel/PublicOf';
import { useViewModel } from '../../../../viewModel/useViewModel';
import { getSearchIcon } from './searchIconComponents';
import type { FolderPillViewModel } from './viewModels/FolderPillViewModel';

/** Clicking the pill keeps the focus in the field. */
const keepFocus = (event: MouseEvent) => {
    event.preventDefault();
};

interface Props {
    viewModel: PublicOf<FolderPillViewModel>;
    /** The ID of the menu the pill opens, which the dialog renders. */
    menuID?: string;
}

/** The folder a search runs in. Clicking it opens the menu of folders, opening search first from the closed box. */
export const FolderPill = ({ viewModel, menuID }: Props) => {
    const { icon, text, label, menu } = useViewModel(viewModel);
    const Icon = getSearchIcon(icon);

    return (
        <button
            type="button"
            className={clsx('search-dialog-pill search-dialog-pill--folder', menu && 'is-selected')}
            aria-label={label}
            aria-haspopup="menu"
            aria-expanded={!!menu}
            aria-controls={menu ? menuID : undefined}
            onMouseDown={keepFocus}
            onClick={() => {
                viewModel.toggleMenu();
            }}
            data-testid={`search-dialog:${viewModel.id}`}
        >
            <Icon size={4} className="shrink-0" />
            <span className="text-nowrap">{text.value}</span>
            <IcChevronUpDown size={4} className="shrink-0" />
        </button>
    );
};
