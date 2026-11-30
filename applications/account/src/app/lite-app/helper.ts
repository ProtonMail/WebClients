import { getProduct } from '@proton/shared/lib/apps/helper';
import { type ProductParam, otherProductParamValues } from '@proton/shared/lib/apps/product';
import { ForkSearchParameters } from '@proton/shared/lib/authentication/fork/constants';
import { getLocalIDForkSearchParameter } from '@proton/shared/lib/authentication/fork/validation';
import { APPS, type APP_NAMES } from '@proton/shared/lib/constants';

export enum SupportedActions {
    /** Lets the user view their profile and manage account security, sessions and privacy from the Wallet app. */
    WalletSettings = 'wallet-settings',
    /** Lets the user permanently delete their Proton account. */
    DeleteAccount = 'delete-account',
    /** Lets the user buy or upgrade a subscription, optionally for a preselected plan, cycle or coupon. */
    SubscribeAccount = 'subscribe-account',
    /** Lets the user buy or upgrade a subscription; renders the same screen as subscribe-account. */
    SubscribeAccountLink = 'subscribe-account-link',
    /**
     * Lets the user manage their addresses, account recovery and data collection preferences.
     * @caller ET apps
     */
    AccountSettings = 'account-settings',
    /**
     * Lets the user change their Mail mailbox settings, such as undo send, swipe actions and auto-delete.
     * @caller ET apps
     */
    EmailSettings = 'email-settings',
    /** Lets the user change their Calendar time zone, layout, language, time format and invitation settings. */
    CalendarSettings = 'calendar-settings',
    /** Lets the user manage their email address, account recovery and data collection from the Calendar app. */
    CalendarAccountSettings = 'calendar-account-settings',
    /** Lets the user subscribe to a calendar from its URL, for the NGC mobile apps. */
    CalendarAddFromUrl = 'calendar-add-from-url',
    /** Lets the user add a public holidays calendar, for the NGC mobile apps. */
    CalendarAddPublicHolidays = 'calendar-add-public-holidays',
    /**
     * Lets the user edit the display name and signature of their email addresses.
     * @caller ET apps
     */
    EmailSignatures = 'email-signatures',
    /**
     * Lets the user create, edit and delete their Mail folders and labels.
     * @caller ET apps
     */
    LabelsSettings = 'labels-settings',
    /**
     * Lets the user manage their Mail spam filters.
     * @caller ET apps
     */
    SpamFiltersSettings = 'spam-filters-settings',
    /**
     * Lets the user control Mail privacy options such as email tracking protection and remote image loading.
     * @caller ET apps
     */
    PrivacySecuritySettings = 'privacy-security-settings',
    /**
     * Lets the user turn inbox categories on or off and choose which ones to show.
     * @caller ET apps
     */
    CategoryView = 'category-view',
    /**
     * Lets the user connect a Gmail account to Proton Mail and optionally import its emails.
     * @caller ET apps
     */
    BYOEMobile = 'byoe-mobile',
    /** Lets the user subscribe to Proton VPN with the Vivaldi offer, or set a password on an OAuth account. */
    VPNLite = 'vpn-lite',
    /** Lets the user sign out of all other devices, with a link to the plan selection to upgrade for more devices. */
    SignOut = 'sign-out',
}

const LITE_APP_BASE_PATH = '/lite/space';

export const LiteAppPaths = {
    Recovery: `${LITE_APP_BASE_PATH}/recovery`,
    Privacy: `${LITE_APP_BASE_PATH}/privacy`,
    Notifications: `${LITE_APP_BASE_PATH}/notifications`,
    Referral: `${LITE_APP_BASE_PATH}/referral`,
} as const;

const list: { value: string; product: ProductParam }[] = [
    { value: 'vpn', product: APPS.PROTONVPN_SETTINGS },
    { value: 'mail', product: APPS.PROTONMAIL },
    { value: 'calendar', product: APPS.PROTONCALENDAR },
    { value: 'drive', product: APPS.PROTONDRIVE },
    { value: 'pass', product: APPS.PROTONPASS },
    { value: 'docs', product: APPS.PROTONDOCS },
    { value: 'lumo', product: APPS.PROTONLUMO },
    { value: 'generic', product: 'generic' },
    { value: 'business', product: 'business' },
];

const isAppName = (product: ProductParam): product is APP_NAMES =>
    !!product && !otherProductParamValues.some((value) => value === product);

/**
 * The `app` search parameter that `getApp` reads back as this app, or as an app of the same product for apps it doesn't
 * list (e.g. the Pass browser extension gets the Pass plans)
 */
export const getAppSearchParam = (app: APP_NAMES) => {
    const product = getProduct(app);
    return (
        list.find((item) => item.product === app) ??
        list.find((item) => isAppName(item.product) && getProduct(item.product) === product)
    )?.value;
};

export const getApp = ({
    app,
    redirect,
    plan,
}: {
    app?: string | null;
    plan?: string | null;
    redirect?: string | undefined;
}): ProductParam => {
    if (app) {
        const match = list.find(({ value }) => value === app);
        if (match) {
            return match.product;
        }
    }
    if (redirect) {
        const match = list.find(({ value }) => redirect.includes(value));
        if (match) {
            return match.product;
        }
    }
    if (plan) {
        const match = list.find(({ value }) => plan.includes(value));
        if (match) {
            return match.product;
        }
    }
    return 'generic';
};

const SESSION_LIMIT_FLOW = 'session-limit';

/** Where the lite app goes back to after an upgrade from the session limit: the sign-in that waits for it. */
export const getSessionLimitReturnUrl = (localID: number) =>
    `/?${new URLSearchParams({ [ForkSearchParameters.LocalID]: `${localID}`, flow: SESSION_LIMIT_FLOW })}`;

/** Only the session limit's way back is accepted on this origin, rebuilt from its parts so nothing else gets through. */
export const getValidatedSessionLimitReturnUrl = (redirect: string | null | undefined) => {
    if (!redirect?.startsWith('/')) {
        return;
    }
    const url = new URL(redirect, window.location.origin);
    const localID = getLocalIDForkSearchParameter(url.searchParams);
    if (
        url.origin !== window.location.origin ||
        url.pathname !== '/' ||
        url.hash ||
        url.searchParams.get('flow') !== SESSION_LIMIT_FLOW ||
        localID === undefined
    ) {
        return;
    }
    return getSessionLimitReturnUrl(localID);
};
