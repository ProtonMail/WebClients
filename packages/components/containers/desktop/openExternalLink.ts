import { invokeInboxDesktopIPC } from '@proton/desktop/ipcHelpers';
import { getCheckoutPath } from '@proton/payments/core/checkout';
import type { CYCLE, PLANS } from '@proton/payments/core/constants';
import { getUpgradePath } from '@proton/payments/core/subscription/upsell';
import { getAppHref } from '@proton/shared/lib/apps/helper';
import { APPS } from '@proton/shared/lib/constants';

export const freeTrialUpgradeClick = (upsellRef: string) => {
    void invokeInboxDesktopIPC({
        type: 'openExternal',
        payload: getAppHref(getUpgradePath({}, upsellRef), APPS.PROTONACCOUNT),
    });
};

export const upgradeButtonClick = (cycle: CYCLE, plan?: PLANS) => {
    const path = getCheckoutPath({
        plan,
        cycle,
        // no canonical
        step: 1,
    });
    void invokeInboxDesktopIPC({
        type: 'openExternal',
        payload: getAppHref(path, APPS.PROTONACCOUNT),
    });
};

export const openLinkInBrowser = (url: string) => {
    void invokeInboxDesktopIPC({ type: 'openExternal', payload: url });
};
