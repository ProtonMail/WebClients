import { getItem } from '@proton/shared/lib/helpers/storage';

// localStorage keys that appBoot.ts reads to draw the static loader skeleton in the user's mailbox layout
export const BOOT_LAYOUT_KEY = 'mailboxBootLayout';
export const MESSAGE_LIST_RATIO_KEY = 'messageListRatio';

export interface BootLayout {
    layout: 'column' | 'row';
    tabs: boolean;
}

/** The saved layout, with no field it can't trust: the value may be missing, from an older version or edited by hand */
export const getBootLayout = (): Partial<BootLayout> => {
    try {
        const value = JSON.parse(getItem(BOOT_LAYOUT_KEY) ?? '{}');
        return {
            layout: value?.layout === 'column' || value?.layout === 'row' ? value.layout : undefined,
            tabs: typeof value?.tabs === 'boolean' ? value.tabs : undefined,
        };
    } catch {
        return {};
    }
};
