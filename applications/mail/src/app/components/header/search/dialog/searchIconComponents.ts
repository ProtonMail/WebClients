import type { IconComponent } from '@proton/icons/component';
import { IcFolder } from '@proton/icons/icons/IcFolder';
import { IcPaperClip } from '@proton/icons/icons/IcPaperClip';

import { getStandardFolders } from '../../../../helpers/labels';
import type { SearchIcon, SearchIconName } from './viewModels/searchIcons';

const ICONS: Record<SearchIconName, IconComponent> = {
    paperClip: IcPaperClip,
};

export const getSearchIcon = (icon: SearchIcon): IconComponent => {
    if (typeof icon === 'string') {
        return ICONS[icon];
    }
    if (icon.folder.isCustom) {
        return IcFolder;
    }
    return getStandardFolders()[icon.folder.id]?.icon ?? IcFolder;
};
