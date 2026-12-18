import { c } from 'ttag';

import type { PublicOf } from '../../../../viewModel/PublicOf';
import { useViewModel } from '../../../../viewModel/useViewModel';
import { SearchDateRangePicker } from './SearchDateRangePicker';
import { SearchFilterMenu } from './SearchFilterMenu';
import type { DateFilterMenuViewModel } from './viewModels/DateFilterMenuViewModel';

interface Props {
    id: string;
    viewModel: PublicOf<DateFilterMenuViewModel>;
}

/** The menu of the Date filter: its presets, or the custom range picker in their place. */
export const DateFilterMenu = ({ id, viewModel }: Props) => {
    const { menu, picker } = useViewModel(viewModel);

    if (picker) {
        return <SearchDateRangePicker id={`${id}-date-range`} picker={picker} />;
    }
    return <SearchFilterMenu id={id} label={c('Search filter').t`Date`} viewModel={menu} />;
};
