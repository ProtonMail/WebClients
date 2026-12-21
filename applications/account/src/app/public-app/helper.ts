import type { ReactNode } from 'react';

import { c } from 'ttag';

import type { ProductParam } from '@proton/shared/lib/apps/product';
import {
    getIsCalendarApp,
    getIsDocsApp,
    getIsDriveApp,
    getIsLumoApp,
    getIsMailApp,
    getIsMeetApp,
    getIsPassApp,
    getIsSpacesApp,
    getIsTranslateApp,
    getIsVPNApp,
    getIsWalletApp,
} from '@proton/shared/lib/authentication/apps';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { BRAND_NAME, VPN_TV_SIGNUP_REDIRECT } from '@proton/shared/lib/constants';
import { getTermsURL, stringifySearchParams } from '@proton/shared/lib/helpers/url';
import { localeCode } from '@proton/shared/lib/i18n';

import { ACCOUNT_PATHS } from '../accountPaths';
import { type ProduceForkData, SSOType } from './actions/forkInterface';
import { getLocalePathPrefix } from './hooks/useLocationWithoutLocale';
import type { LocalRedirect } from './localRedirect';
import { getLocaleMapping } from './localePrefix';

export const getLoginUrl = (localePath: string, app: APP_NAMES | undefined) => {
    const { path } = (() => {
        if (getIsMailApp(app)) {
            return { path: ACCOUNT_PATHS.MAIL_SIGN_IN };
        }
        if (getIsCalendarApp(app)) {
            return { path: ACCOUNT_PATHS.CALENDAR_SIGN_IN };
        }
        if (getIsDriveApp(app)) {
            return { path: ACCOUNT_PATHS.DRIVE_SIGN_IN };
        }
        if (getIsDocsApp(app)) {
            return { path: ACCOUNT_PATHS.DOCS_SIGN_IN };
        }
        if (getIsPassApp(app)) {
            return { path: ACCOUNT_PATHS.PASS_SIGN_IN };
        }
        if (getIsVPNApp(app)) {
            return { path: ACCOUNT_PATHS.VPN_SIGN_IN };
        }
        if (getIsWalletApp(app)) {
            return { path: ACCOUNT_PATHS.WALLET_SIGN_IN };
        }
        if (getIsTranslateApp(app)) {
            return { path: ACCOUNT_PATHS.TRANSLATE_SIGN_IN };
        }
        if (getIsLumoApp(app)) {
            return { path: ACCOUNT_PATHS.LUMO_SIGN_IN };
        }
        if (getIsMeetApp(app)) {
            return { path: ACCOUNT_PATHS.MEET_SIGN_IN };
        }
        if (getIsSpacesApp(app)) {
            return { path: ACCOUNT_PATHS.SPACES_SIGN_IN };
        }

        return { path: ACCOUNT_PATHS.LOGIN };
    })();
    return `${localePath}${path}`;
};

const getReauthUrl = (localePath: string) => {
    return `${localePath}${ACCOUNT_PATHS.REAUTH}`;
};

const getAppSwitcherUrl = (localePath: string) => {
    return `${localePath}${ACCOUNT_PATHS.APP_SWITCHER}`;
};

const getSignupUrl = (
    localePath: string,
    forkState: ProduceForkData | undefined | null,
    app: APP_NAMES | undefined,
    productParam: ProductParam,
    searchParams: URLSearchParams
) => {
    const { path, params } = (() => {
        if (forkState?.type === SSOType.OAuth) {
            return { path: ACCOUNT_PATHS.SIGNUP, params: {} };
        }

        let params: { [key: string]: string | null } = {};

        for (const key of ['plan', 'cycle', 'currency', 'mode']) {
            params[key] = searchParams.get(key);
        }

        if (forkState?.type === SSOType.Proton) {
            const { plan, cycle } = forkState.payload.forkParameters;
            params = plan ? { plan, ...(cycle ? { cycle: `${cycle}` } : {}) } : {};
        }

        if (getIsMailApp(app)) {
            return { path: ACCOUNT_PATHS.MAIL_SIGNUP, params };
        }
        if (getIsCalendarApp(app)) {
            return { path: ACCOUNT_PATHS.CALENDAR_SIGNUP, params };
        }
        if (getIsDriveApp(app)) {
            return { path: ACCOUNT_PATHS.DRIVE_SIGNUP, params };
        }
        if (getIsDocsApp(app)) {
            return { path: ACCOUNT_PATHS.DOCS_SIGNUP, params };
        }
        if (getIsPassApp(app)) {
            return { path: ACCOUNT_PATHS.PASS_SIGNUP, params };
        }
        if (getIsVPNApp(app)) {
            return { path: ACCOUNT_PATHS.VPN_SIGNUP, params };
        }
        if (getIsWalletApp(app)) {
            return { path: ACCOUNT_PATHS.WALLET_SIGNUP, params };
        }
        if (getIsTranslateApp(app)) {
            return { path: ACCOUNT_PATHS.TRANSLATE_SIGNUP, params };
        }
        if (getIsLumoApp(app)) {
            return { path: ACCOUNT_PATHS.LUMO_SIGNUP, params };
        }
        if (getIsMeetApp(app)) {
            return { path: ACCOUNT_PATHS.MEET_SIGNUP, params };
        }
        if (getIsSpacesApp(app)) {
            return { path: ACCOUNT_PATHS.SPACES_SIGNUP, params };
        }

        if (productParam === 'business') {
            return { path: ACCOUNT_PATHS.BUSINESS_SIGNUP, params };
        }
        return { path: ACCOUNT_PATHS.SIGNUP, params };
    })();

    return `${localePath}${path}${stringifySearchParams(params, '?')}`;
};

/**
 * Note: These are paths, and may contain query strings.
 */
export interface Paths {
    login: string;
    signup: string;
    switch: string;
    reauth: string;
    appSwitcher: string;
    reset: string;
    forgotUsername: string;
    signinHelp: string;
    signinAnotherDevice: string;
    tvSignup: string;
}

export const getPaths = ({
    maybeLocalePrefix,
    productParam,
    app,
    forkState,
    searchParams,
}: {
    maybeLocalePrefix: string;
    forkState: ProduceForkData | undefined | null;
    app: APP_NAMES | undefined;
    productParam: ProductParam;
    searchParams: URLSearchParams;
}): Paths => {
    const localePrefix = maybeLocalePrefix || getLocaleMapping(localeCode);
    const prefix = getLocalePathPrefix(localePrefix);
    return {
        login: getLoginUrl(prefix, app),
        switch: `${prefix}${ACCOUNT_PATHS.SWITCH}`,
        reauth: getReauthUrl(prefix),
        appSwitcher: getAppSwitcherUrl(prefix),
        signup: getSignupUrl(prefix, forkState, app, productParam, searchParams),
        forgotUsername: `${prefix}${ACCOUNT_PATHS.FORGOT_USERNAME}`,
        reset: `${prefix}${ACCOUNT_PATHS.RESET_PASSWORD}`,
        signinHelp: `${prefix}${ACCOUNT_PATHS.SIGNIN_HELP}`,
        signinAnotherDevice: `${prefix}${ACCOUNT_PATHS.SIGN_IN_WITH_ANOTHER_DEVICE}`,
        tvSignup: `${VPN_TV_SIGNUP_REDIRECT}`,
    };
};

export const getLocaleTermsURL = (app: APP_NAMES | undefined) => {
    return getTermsURL(app, getLocaleMapping(localeCode));
};

export const getPreAppIntent = ({
    forkState,
    localRedirect: maybeLocalRedirect,
    queryAppIntent: maybeQueryAppIntent,
}: {
    localRedirect: LocalRedirect | undefined;
    forkState: ProduceForkData | undefined | null;
    queryAppIntent: APP_NAMES | undefined;
}) => {
    return (
        (forkState?.type === SSOType.Proton && forkState.payload.forkParameters.app) ||
        maybeLocalRedirect?.toApp ||
        maybeQueryAppIntent
    );
};

export const getEmailVerificationCodeText = (emailAddress: ReactNode) => {
    return c('Info')
        .jt`An email with a verification code was just sent to ${emailAddress}. If you can’t find the message in your inbox, please check your spam folder.`;
};

export const getSMSVerificationCodeText = (phoneNumber: ReactNode) => {
    return c('Info').jt`An SMS with a verification code was just sent to ${phoneNumber}.`;
};

export const getResendSMSVerificationCodeText = (phoneNumber: ReactNode) => {
    return c('Info')
        .jt`${BRAND_NAME} will send a verification code to ${phoneNumber}. Standard message rates may apply.`;
};

/** Why a flow went back to its first step: its unauthenticated session expired. */
export const getSessionExpiredMessage = () => {
    return c('Error').t`The session has expired. Please try again.`;
};

export const getContinueToString = (product: string) => {
    return c('Info').t`To continue to ${product}`;
};
