import type { IconComponent } from '@proton/icons/component';
import { IcFolder } from '@proton/icons/icons/IcFolder';

import { getStandardFolders } from '../../../../helpers/labels';
import type { SearchIcon } from './viewModels/searchIcons';

export const getSearchIcon = (icon: SearchIcon): IconComponent => {
    if (icon.folder.isCustom) {
        return IcFolder;
    }
    return getStandardFolders()[icon.folder.id]?.icon ?? IcFolder;
};
