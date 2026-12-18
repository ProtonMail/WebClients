import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';

import type { PublicOf } from '../../../../viewModel/PublicOf';
import { useViewModel } from '../../../../viewModel/useViewModel';
import { SearchPill } from './SearchPill';
import type { CollapsedFiltersPillViewModel } from './viewModels/CollapsedFiltersPillViewModel';

interface Props {
    viewModel: PublicOf<CollapsedFiltersPillViewModel>;
}

/** The closed box's "N filters" pill, with the folder and each filter in its tooltip. */
export const CollapsedFiltersPill = ({ viewModel }: Props) => {
    const { details } = useViewModel(viewModel);

    return (
        <Tooltip
            title={
                <ul className="unstyled m-0 text-left">
                    {details.map((detail, index) => {
                        // The folder and a filter can share a name, such as Starred
                        return <li key={`${index}-${detail}`}>{detail}</li>;
                    })}
                </ul>
            }
        >
            {/* Takes the pointer for its tooltip, so a click on it opens search like the rest of the box */}
            {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the box's own button opens search from the keyboard */}
            <span
                className="search-box-collapsed-pill inline-flex shrink-0"
                onClick={(event) => {
                    // The × removes the filters without opening search
                    if (event.target instanceof Element && event.target.closest('button')) {
                        return;
                    }
                    viewModel.open();
                }}
            >
                <SearchPill viewModel={viewModel} />
            </span>
        </Tooltip>
    );
};
