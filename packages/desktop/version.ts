import type { APP_NAMES } from '@proton/shared/lib/constants';
import { electronAppVersion } from '@proton/shared/lib/helpers/desktop';

import { getInboxDesktopInfo, hasInboxDesktopFeature, invokeInboxDesktopIPC } from './ipcHelpers';

export const addDesktopAppVersion = (appVersion: string) => {
    return `${electronAppVersion} (${appVersion})`;
};

export const storeAppVersion = (name: APP_NAMES, version: string) => {
    if (!hasInboxDesktopFeature('StoreVersion')) {
        return;
    }
    void invokeInboxDesktopIPC({ type: 'storeAppVersion', payload: { name, version } });
};

export const getAllAppVersions = (): string => {
    if (!hasInboxDesktopFeature('StoreVersion')) {
        return electronAppVersion ?? '';
    }

    return getInboxDesktopInfo('getAllAppVersions');
};
