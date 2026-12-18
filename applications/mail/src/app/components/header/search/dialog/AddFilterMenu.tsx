import type { ReactNode } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { IcChevronLeft } from '@proton/icons/icons/IcChevronLeft';

import type { PublicOf } from '../../../../viewModel/PublicOf';
import { useOptionalViewModel, useViewModel } from '../../../../viewModel/useViewModel';
import { DateFilterMenu } from './DateFilterMenu';
import { SearchFilterMenu } from './SearchFilterMenu';
import type { AddFilterViewModel } from './viewModels/AddFilterViewModel';

interface BackHeaderProps {
    title: string;
    viewModel: PublicOf<AddFilterViewModel>;
    children: ReactNode;
}

/** The menu of a filter, under a header that goes back to the list of filters. */
const BackHeader = ({ title, viewModel, children }: BackHeaderProps) => {
    return (
        <>
            <Button
                shape="ghost"
                size="tiny"
                fullWidth
                className="search-dialog-menu-back"
                onClick={() => {
                    viewModel.back();
                }}
            >
                <IcChevronLeft size={4} className="shrink-0" />
                <span className="text-ellipsis">{title}</span>
            </Button>
            {children}
        </>
    );
};

interface Props {
    id: string;
    viewModel: PublicOf<AddFilterViewModel>;
}

/** The menu of +: the filters it adds, or the menu of the one picked, under a back header. */
export const AddFilterMenu = ({ id, viewModel }: Props) => {
    const { menu, dateMenu, labelMenu, categoryMenu } = useViewModel(viewModel);
    const dateMenuState = useOptionalViewModel(dateMenu);

    if (dateMenu) {
        const title = dateMenuState?.picker ? c('Search filter').t`Custom range` : c('Search filter').t`Date`;
        return (
            <BackHeader title={title} viewModel={viewModel}>
                <DateFilterMenu id={id} viewModel={dateMenu} />
            </BackHeader>
        );
    }
    if (labelMenu) {
        const title = c('Search filter').t`Label`;
        return (
            <BackHeader title={title} viewModel={viewModel}>
                <SearchFilterMenu id={id} label={title} viewModel={labelMenu} />
            </BackHeader>
        );
    }
    if (categoryMenu) {
        const title = c('Search filter').t`Category`;
        return (
            <BackHeader title={title} viewModel={viewModel}>
                <SearchFilterMenu id={id} label={title} viewModel={categoryMenu} />
            </BackHeader>
        );
    }
    if (menu) {
        return <SearchFilterMenu id={id} label={c('Action').t`Add filter`} viewModel={menu} />;
    }
    return null;
};
