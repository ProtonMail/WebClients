import { PLANS } from '@proton/payments/core/constants';
import { getHas2025OfferCoupon } from '@proton/payments/core/subscription/helpers';
import { stripTrailingSlash } from '@proton/shared/lib/helpers/string';
import { ThemeModeSetting, ThemeTypes } from '@proton/theme/constants';
import type { ThemeSetting } from '@proton/theme/themes';

import { ACCOUNT_PATHS } from '../../accountPaths';
import { stripLocaleTagPrefix } from '../localePrefix';

/**
 * Primary purpose of this functionality is to ensure that the initial loader page has the same theme
 * as the rest of the page to avoid a flash
 */
export const getThemeFromLocation = (
    location: Location,
    searchParams: URLSearchParams
): Partial<ThemeSetting> | null => {
    const pathname = stripTrailingSlash(stripLocaleTagPrefix(location.pathname).pathname);

    const hasBFCoupon = getHas2025OfferCoupon(searchParams.get('coupon')?.toUpperCase());
    const hasVisionary = searchParams.get('plan')?.toLowerCase() === PLANS.VISIONARY;
    const hasDarkTheme = searchParams.get('theme') === 'dark';

    if (pathname === ACCOUNT_PATHS.PASS_SIGNUP && searchParams.get('mode') === 'ctx') {
        return {
            DarkTheme: ThemeTypes.Carbon,
            Mode: ThemeModeSetting.Dark,
        };
    }

    if (pathname === ACCOUNT_PATHS.SPACES_SIGN_IN || pathname === ACCOUNT_PATHS.SPACES_SIGNUP) {
        return {
            LightTheme: ThemeTypes.Storefront,
            // Spaces styles its own page colors; Carbon's neutral greys keep popovers and dropdowns in line, unlike purple Storefront dark
            DarkTheme: ThemeTypes.Carbon,
            Mode: hasDarkTheme ? ThemeModeSetting.Dark : ThemeModeSetting.Auto,
        };
    }

    if (
        (pathname.includes('signup') && (hasBFCoupon || hasVisionary || hasDarkTheme)) ||
        pathname === ACCOUNT_PATHS.PASS_SIGNUP_B2B ||
        pathname === ACCOUNT_PATHS.MAIL_SIGNUP_B2B ||
        pathname === ACCOUNT_PATHS.DRIVE_SIGNUP_B2B ||
        pathname === ACCOUNT_PATHS.LUMO_SIGNUP_B2B ||
        pathname === ACCOUNT_PATHS.BUSINESS_SIGNUP ||
        pathname === ACCOUNT_PATHS.BUSINESS_SIGNUP_GENERIC ||
        pathname === ACCOUNT_PATHS.BUSINESS_REFERRAL ||
        pathname === ACCOUNT_PATHS.BUSINESS_REFERRAL_SIGNUP
    ) {
        return {
            DarkTheme: ThemeTypes.Storefront,
            Mode: ThemeModeSetting.Dark,
        };
    }

    if (pathname === ACCOUNT_PATHS.WALLET_SIGNUP) {
        return {
            LightTheme: ThemeTypes.StorefrontWallet,
            Mode: ThemeModeSetting.Light,
        };
    }

    if (pathname === ACCOUNT_PATHS.MEET_SIGNUP) {
        return {
            DarkTheme: ThemeTypes.Carbon,
            Mode: ThemeModeSetting.Dark,
        };
    }

    if (
        pathname.includes('signup') ||
        pathname === ACCOUNT_PATHS.REFERRAL_SIGNUP ||
        pathname === ACCOUNT_PATHS.REFERRAL_PLAN_SELECTION ||
        pathname === ACCOUNT_PATHS.START ||
        pathname === ACCOUNT_PATHS.PASS_SIGNUP ||
        pathname === ACCOUNT_PATHS.MAIL_SIGNUP ||
        pathname === ACCOUNT_PATHS.CALENDAR_SIGNUP ||
        pathname === ACCOUNT_PATHS.DRIVE_SIGNUP ||
        pathname === ACCOUNT_PATHS.DOCS_SIGNUP ||
        pathname === ACCOUNT_PATHS.VPN_SIGNUP ||
        pathname === ACCOUNT_PATHS.LUMO_SIGNUP ||
        pathname === ACCOUNT_PATHS.BORN_PRIVATE_ACTIVATE ||
        pathname === ACCOUNT_PATHS.BORN_PRIVATE_RECOVERY
    ) {
        return {
            LightTheme: ThemeTypes.Storefront,
            Mode: ThemeModeSetting.Light,
        };
    }

    if (pathname === ACCOUNT_PATHS.PASS_EXTENSION_ONBOARDING || pathname === ACCOUNT_PATHS.PASS_ACCOUNT_ONBOARDING) {
        return {
            DarkTheme: ThemeTypes.PassDark,
            Mode: ThemeModeSetting.Dark,
        };
    }

    return null;
};
