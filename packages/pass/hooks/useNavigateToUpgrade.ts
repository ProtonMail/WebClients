import { useSelector } from 'react-redux';

import { PLANS } from '@proton/payments/core/constants';

import { useAuthStore } from '../components/Core/AuthStoreProvider';
import { usePassCore } from '../components/Core/PassCoreProvider';
import { AccountPath, SAFARI_URL_SCHEME, type UpsellRef, UpsellRefPrefix } from '../constants';
import { withLiteForkSelector } from '../lib/auth/lite';
import type { AuthStore } from '../lib/auth/store';
import { selectUserPlan } from '../store/selectors/user';
import type { PassPlanResponse } from '../types/api/pass';
import type { MaybeNull } from '../types/utils';
import type { ClientEndpoint } from '../types/worker/runtime';
import type { PassConfig } from './usePassConfig';

/** Prefer navigating to signup from extension/desktop
 * as we cannot guarantee the session exists */
const PASS_UPGRADE_PATH = EXTENSION_BUILD || DESKTOP_BUILD ? 'pass/signup' : 'pass/dashboard';
/** Note: `pass/upgrade` route is only available to free Proton users, not paid users (e.g Pass Plus, Mail Plus...) */
const PASS_UPGRADE_PATH_PROTON_FREE = EXTENSION_BUILD || DESKTOP_BUILD ? 'pass/signup' : 'pass/upgrade';

/** Extension and desktop have no guarantee that the browser still holds a valid web
 * session, so the account page would ask the user to sign in again. The lite app
 * consumes a fork of the client's own session instead, and shows the checkout alone. */
const PASS_UPGRADE_PATH_LITE = 'lite';
const LITE_SUBSCRIBE_ACTION = 'subscribe-account';
const canUseLiteUpgrade = (EXTENSION_BUILD || DESKTOP_BUILD) && BUILD_TARGET !== 'safari';

type UpgradeOptions = {
    coupon?: MaybeNull<string>;
    cycle?: string;
    disableEdit?: boolean;
    email?: string;
    offer?: string;
    path?: string;
    plan?: string;
    targetPage?: 'compare';
    type?: string;
    /** When PassNavbarUpgradeToAccount is enabled, upgrade button opens
     * account upgrade page (`u/<localID>/pass/upgrade`)
     * instead of the signup page. */
    upgradeToAccount?: boolean;
    upsellRef?: UpsellRef;
};

/** Pass Basic admins upgrade from the plan comparison on the account dashboard. The explicit path keeps
 * desktop and the extension off `pass/signup`, for upsells that don't go through `UpgradeButton`.
 * TODO: apply to every Pass B2B admin, like `UpgradeButton` does through `selectB2BUpsell` */
export const PASS_BASIC_ADMIN_UPGRADE = {
    path: AccountPath.DASHBOARD,
    plan: PLANS.PASS_BASIC,
    targetPage: 'compare',
} as const satisfies UpgradeOptions;

type UpgradeConfig = {
    authStore: MaybeNull<AuthStore>;
    config: PassConfig;
    endpoint: ClientEndpoint;
    /** If true, the default upgrade link will be `pass/upgrade` */
    isFree?: boolean;
};

/** The lite upgrade page only knows how to render a checkout: callers targeting a
 * dedicated flow (`path`, `offer`, `email`, plan comparison) keep their own page. */
const canUpgradeViaLite = (options: UpgradeOptions): boolean =>
    canUseLiteUpgrade && !options.path && !options.offer && !options.email && !options.targetPage;

const upgradeURLBuilder =
    ({ authStore, endpoint, config, isFree }: UpgradeConfig) =>
    (options: UpgradeOptions, lite: boolean = false): string => {
        const searchParams = new URLSearchParams();

        const refPrefix: UpsellRefPrefix = (() => {
            switch (endpoint) {
                case 'desktop':
                    return UpsellRefPrefix.Desktop;
                case 'web':
                    return UpsellRefPrefix.Web;
                default:
                    return UpsellRefPrefix.Extension;
            }
        })();

        const defaultUpgradePath = isFree ? PASS_UPGRADE_PATH_PROTON_FREE : PASS_UPGRADE_PATH;
        const localID = authStore?.getLocalID();

        /** When PassNavbarUpgradeToAccount is enabled, upsell opens the account upgrade page instead of signup.
         * The local ID is embedded in the path (`u/<localID>`) rather than appended as a `u` query param.
         * ie …/u/0/pass/upgrade?ref=… instead of …/pass/signup?ref=…&u=0
         * Only applies to the default upgrade path: callers passing an explicit `path` (e.g. business
         * signup) or a targeted `coupon`/`offer` keep their dedicated checkout flow. */
        const useAccountUpgrade = Boolean(
            options.upgradeToAccount &&
            !options.path &&
            !options.coupon &&
            !options.offer &&
            (EXTENSION_BUILD || DESKTOP_BUILD) &&
            BUILD_TARGET !== 'safari' &&
            localID !== undefined
        );

        if (options.coupon) searchParams.append('coupon', options.coupon);
        if (options.cycle) searchParams.append('cycle', options.cycle);
        if (options.disableEdit) searchParams.append('edit', 'disable');
        if (options.email) searchParams.append('email', options.email);
        if (options.offer) searchParams.append('offer', options.offer);
        if (options.plan) searchParams.append('plan', options.plan);
        if (options.targetPage) searchParams.append('target', options.targetPage);
        if (options.upsellRef) searchParams.append('ref', `${refPrefix}_${options.upsellRef}`);
        if (options.type) searchParams.append('type', options.type);

        /** The fork in the URL fragment carries the session, so no `u` local ID is needed. */
        if (lite) {
            searchParams.append('action', LITE_SUBSCRIBE_ACTION);
            searchParams.append('app', 'pass');
        } else if (!options.email && !useAccountUpgrade && localID !== undefined) {
            searchParams.append('u', localID.toString());
        }

        const path = (() => {
            if (lite) return PASS_UPGRADE_PATH_LITE;
            if (useAccountUpgrade) return `u/${localID}/pass/upgrade`;
            return options.path ?? defaultUpgradePath;
        })();

        return BUILD_TARGET === 'safari'
            ? `${SAFARI_URL_SCHEME}//upgrade?${searchParams.toString()}`
            : `${config.SSO_URL}/${path}?${searchParams.toString()}`;
    };

const useNavigateToUpgradeBase = (options: UpgradeOptions, userPlan?: MaybeNull<PassPlanResponse>) => {
    const { onLink, config, endpoint, getLiteForkSelector } = usePassCore();
    const authStore = useAuthStore();
    const isFree = userPlan?.InternalName === 'free';

    /** explicitly add `void` to allow piping */
    return (overwrite: UpgradeOptions | void = {}) => {
        const upgradeOptions = { ...options, ...overwrite };
        const buildURL = upgradeURLBuilder({ authStore, endpoint, config, isFree });

        if (!getLiteForkSelector || !canUpgradeViaLite(upgradeOptions)) {
            return onLink(buildURL(upgradeOptions), { replace: false });
        }

        /** Falls back to the regular upgrade page when the session cannot be forked:
         * the user may have to sign in again, but the upsell still opens. */
        void getLiteForkSelector()
            .catch(() => null)
            .then((selector) => {
                const href = selector
                    ? withLiteForkSelector(buildURL(upgradeOptions, true), selector)
                    : buildURL(upgradeOptions);

                onLink(href, { replace: false });
            });
    };
};

/** Do not use this function in non-redux contexts such as extension autofill dropdown */
const useNavigateToUpgradeWithRedux = (options: UpgradeOptions) => {
    const userPlan = useSelector(selectUserPlan);
    return useNavigateToUpgradeBase(options, userPlan);
};

/** `pathRef` will be passed to the upgrade link */
export const useNavigateToUpgrade = EXTENSION_BUILD ? useNavigateToUpgradeBase : useNavigateToUpgradeWithRedux;
