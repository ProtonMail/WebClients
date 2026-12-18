import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { IcPlus } from '@proton/icons/icons/IcPlus';
import clsx from '@proton/utils/clsx';

import type { PublicOf } from '../../../../viewModel/PublicOf';
import { useViewModel } from '../../../../viewModel/useViewModel';
import type { AddFilterViewModel } from './viewModels/AddFilterViewModel';

interface Props {
    viewModel: PublicOf<AddFilterViewModel>;
    /** The ID of the menu + opens, which the dialog renders. */
    menuID: string;
}

export const AddFilterButton = ({ viewModel, menuID }: Props) => {
    const { menu } = useViewModel(viewModel);
    const isMenuOpen = !!menu;

    return (
        <Button
            icon
            shape="solid"
            color="weak"
            size="small"
            className={clsx('search-dialog-add-filter shrink-0', isMenuOpen && 'is-selected')}
            aria-label={c('Action').t`Add filter`}
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            aria-controls={isMenuOpen ? menuID : undefined}
            // Clicking keeps the focus in the field
            onMouseDown={(event) => {
                event.preventDefault();
            }}
            onClick={() => {
                viewModel.toggleMenu();
            }}
            data-testid="search-dialog:add-filter"
        >
            <IcPlus size={4} />
        </Button>
    );
};
