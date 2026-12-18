import { useEffect } from 'react';

import { useCategoriesData } from '@proton/mail/features/categoriesView/useCategoriesData';
import { useMailSettings } from '@proton/mail/store/mailSettings/hooks';
import { setItem } from '@proton/shared/lib/helpers/storage';

import { BOOT_LAYOUT_KEY, type BootLayout, getBootLayout } from './appBootLayout';
import { isColumnMode } from './helpers/mailSettings';

// Saves the mailbox layout for appBoot.ts, so the next static loader skeleton draws the same layout
const BootLayoutHints = () => {
    const [mailSettings] = useMailSettings();
    const layout = isColumnMode(mailSettings) ? 'column' : 'row';

    const { activeCategoriesTabs, isCategoryViewEnabledSettled } = useCategoriesData();
    const hasTabs = activeCategoriesTabs.length > 0;

    useEffect(() => {
        // Until the categories are settled, keep the tabs the last session saved
        const bootLayout: BootLayout = {
            layout,
            tabs: isCategoryViewEnabledSettled ? hasTabs : getBootLayout().tabs === true,
        };
        setItem(BOOT_LAYOUT_KEY, JSON.stringify(bootLayout));
    }, [layout, hasTabs, isCategoryViewEnabledSettled]);

    return null;
};

export default BootLayoutHints;
