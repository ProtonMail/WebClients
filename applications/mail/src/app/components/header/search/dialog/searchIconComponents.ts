import type { IconComponent } from '@proton/icons/component';
import { IcCalendarDay } from '@proton/icons/icons/IcCalendarDay';
import { IcDrawerDividers } from '@proton/icons/icons/IcDrawerDividers';
import { IcEnvelopeDot } from '@proton/icons/icons/IcEnvelopeDot';
import { IcFolder } from '@proton/icons/icons/IcFolder';
import { IcPaperClip } from '@proton/icons/icons/IcPaperClip';
import { IcSliders } from '@proton/icons/icons/IcSliders';
import { IcStar } from '@proton/icons/icons/IcStar';
import { IcTag } from '@proton/icons/icons/IcTag';
import { getCategoryIconComponent } from '@proton/mail/features/categoriesView/CategoryIcon';

import { getStandardFolders } from '../../../../helpers/labels';
import type { SearchIcon, SearchIconName } from './viewModels/searchIcons';

const ICONS: Record<SearchIconName, IconComponent> = {
    paperClip: IcPaperClip,
    envelopeDot: IcEnvelopeDot,
    star: IcStar,
    tag: IcTag,
    drawerDividers: IcDrawerDividers,
    calendarDay: IcCalendarDay,
    sliders: IcSliders,
};

export const getSearchIcon = (icon: SearchIcon): IconComponent => {
    if (typeof icon === 'string') {
        return ICONS[icon];
    }
    if ('categoryID' in icon) {
        return getCategoryIconComponent(icon.categoryID, 'filled');
    }
    if (icon.folder.isCustom) {
        return IcFolder;
    }
    return getStandardFolders()[icon.folder.id]?.icon ?? IcFolder;
};
