import type { MouseEvent } from 'react';

import { c } from 'ttag';

import { IcCross } from '@proton/icons/icons/IcCross';

import type { PublicOf } from '../../../../viewModel/PublicOf';
import { useViewModel } from '../../../../viewModel/useViewModel';
import { getSearchIcon } from './searchIconComponents';
import type { PillViewModel } from './viewModels/PillViewModel';

/** Clicking a pill or its × keeps the focus in the field. */
const keepFocus = (event: MouseEvent) => {
    event.preventDefault();
};

interface Props {
    viewModel: PublicOf<PillViewModel>;
}

/** A filter of the search, in the closed box or the dialog, with its × when it can be removed. */
export const SearchPill = ({ viewModel }: Props) => {
    const { icon, text, label, removable } = useViewModel(viewModel);
    const Icon = getSearchIcon(icon);

    return (
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- only keeps the focus in the field; × is the interactive part
        <span className="search-dialog-pill search-dialog-pill--filter" onMouseDown={keepFocus}>
            <Icon size={4} className="shrink-0" />
            {text.prefix && <span className="color-weak text-nowrap">{text.prefix}</span>}
            <span className="search-dialog-pill-value">{text.value}</span>
            {removable && (
                <button
                    type="button"
                    className="search-dialog-pill-remove"
                    // translator: Label of the × button of a search filter, e.g. "Remove Has attachment"
                    aria-label={c('Search filter').t`Remove ${label}`}
                    onMouseDown={keepFocus}
                    onClick={() => {
                        viewModel.remove();
                    }}
                    data-testid={`search-dialog:remove-${viewModel.id}`}
                >
                    <IcCross size={4} />
                </button>
            )}
        </span>
    );
};
