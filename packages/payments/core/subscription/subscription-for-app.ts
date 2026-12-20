import { getAppFromPathnameSafe } from '@proton/shared/lib/apps/slugHelper';
import { APPS, type APP_NAMES } from '@proton/shared/lib/constants';

import { getEntitlementsPerSubscription } from '../entitlements/entitlement-grants';
import { EntitlementName } from '../entitlements/entitlement-names';
import type { EntitlementCatalog } from '../entitlements/interface';
import { type ProductFlag, isProductFlag } from '../entitlements/product-flags';
import type { Subscription } from './interface';

export const appsByProductFlag: Record<ProductFlag, readonly APP_NAMES[]> = {
    [EntitlementName.FlagsInbox]: [APPS.PROTONMAIL, APPS.PROTONCALENDAR],
    [EntitlementName.FlagsDrive]: [
        APPS.PROTONDRIVE,
        APPS.PROTONDOCS,
        APPS.PROTONDOCSEDITOR,
        APPS.PROTONSHEETS,
        APPS.PROTONSHEETSEDITOR,
    ],
    [EntitlementName.FlagsPass]: [APPS.PROTONPASS, APPS.PROTONPASSBROWSEREXTENSION],
    [EntitlementName.FlagsVpn]: [APPS.PROTONVPN_SETTINGS, APPS.PROTONVPNBROWSEREXTENSION],
    // Translate is sold through Lumo plans.
    [EntitlementName.FlagsLumo]: [APPS.PROTONLUMO, APPS.PROTONTRANSLATE],
    [EntitlementName.FlagsMeet]: [APPS.PROTONMEET],
    [EntitlementName.FlagsWallet]: [APPS.PROTONWALLET],
};

const productFlags = Object.keys(appsByProductFlag) as ProductFlag[];

export const getSettingsApp = (appName: APP_NAMES, pathname: string): APP_NAMES =>
    appName === APPS.PROTONACCOUNT ? (getAppFromPathnameSafe(pathname) ?? appName) : appName;

export const getProductFlagForApp = (appName: APP_NAMES): ProductFlag | undefined =>
    productFlags.find((flag) => appsByProductFlag[flag].includes(appName));

const getGrantedProductFlags = (
    entitlementCatalog: EntitlementCatalog | undefined,
    subscription: Subscription
): ProductFlag[] =>
    getEntitlementsPerSubscription(entitlementCatalog, subscription)
        .filter((entitlement) => entitlement.quantity > 0)
        .map((entitlement) => entitlement.name)
        .filter(isProductFlag);

export const getSubscriptionsCoveringApp = (
    subscriptions: Subscription[],
    entitlementCatalog: EntitlementCatalog | undefined,
    appName: APP_NAMES
): Subscription[] => {
    const productFlag = getProductFlagForApp(appName);
    if (!productFlag) {
        return [];
    }

    return subscriptions.filter((subscription) =>
        getGrantedProductFlags(entitlementCatalog, subscription).includes(productFlag)
    );
};

export const getSubscriptionWithAppProduct = (
    subscriptions: Subscription[],
    entitlementCatalog: EntitlementCatalog | undefined,
    appName: APP_NAMES
): Subscription | undefined => {
    const productFlag = getProductFlagForApp(appName);
    if (!productFlag) {
        return undefined;
    }

    const candidates = subscriptions
        .map((subscription) => ({
            subscription,
            productFlags: getGrantedProductFlags(entitlementCatalog, subscription),
        }))
        .filter((candidate) => candidate.productFlags.includes(productFlag));

    if (candidates.length === 0) {
        return undefined;
    }

    return candidates.reduce((best, candidate) =>
        candidate.productFlags.length > best.productFlags.length ? candidate : best
    ).subscription;
};

export const getSubscriptionForApp = (
    subscriptions: Subscription[],
    entitlementCatalog: EntitlementCatalog | undefined,
    appName: APP_NAMES
): Subscription | undefined =>
    getSubscriptionWithAppProduct(subscriptions, entitlementCatalog, appName) ?? subscriptions[0];

export const isMissingAppProduct = ({
    app,
    subscriptions,
    entitlementCatalog,
    isFree,
}: {
    app: APP_NAMES;
    subscriptions: Subscription[];
    entitlementCatalog: EntitlementCatalog | undefined;
    isFree: boolean;
}): boolean => {
    const cannotReadSubscriptions = subscriptions.length === 0 && !isFree;
    const appProductFlag = getProductFlagForApp(app);
    if (cannotReadSubscriptions || !entitlementCatalog || !appProductFlag) {
        return isFree;
    }

    return !subscriptions.some((subscription) =>
        getGrantedProductFlags(entitlementCatalog, subscription).includes(appProductFlag)
    );
};
