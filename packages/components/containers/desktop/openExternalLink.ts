import { invokeInboxDesktopIPC } from '@proton/desktop/ipcHelpers';
import { getCheckoutPath } from '@proton/payments/core/checkout';
import type { CYCLE, PLANS } from '@proton/payments/core/constants';
import { getUpgradePath } from '@proton/payments/core/subscription/upsell';
import { getAppHref } from '@proton/shared/lib/apps/helper';
import { getSlugFromApp } from '@proton/shared/lib/apps/slugHelper';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { APPS } from '@proton/shared/lib/constants';

const getUpgradeLinkApp = (appName: APP_NAMES | undefined) => (appName === APPS.PROTONACCOUNT ? undefined : appName);

export const freeTrialUpgradeClick = (upsellRef: string, appName: APP_NAMES) => {
    const app = getUpgradeLinkApp(appName);
    const slug = app ? `/${getSlugFromApp(app)}` : '';
    void invokeInboxDesktopIPC({
        type: 'openExternal',
        payload: getAppHref(`${slug}${getUpgradePath({}, upsellRef)}`, APPS.PROTONACCOUNT),
    });
};

export const upgradeButtonClick = (cycle: CYCLE, plan: PLANS | undefined, appName: APP_NAMES | undefined) => {
    const path = getCheckoutPath(
        {
            plan,
            cycle,
            // no canonical
            step: 1,
        },
        getUpgradeLinkApp(appName)
    );
    void invokeInboxDesktopIPC({
        type: 'openExternal',
        payload: getAppHref(path, APPS.PROTONACCOUNT),
    });
};

export const openLinkInBrowser = (url: string) => {
    void invokeInboxDesktopIPC({ type: 'openExternal', payload: url });
};
