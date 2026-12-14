import type { APP_NAMES } from '@proton/shared/lib/constants';
import { APPS } from '@proton/shared/lib/constants';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import {
    getIsExternalAccount,
    getIsGlobalSSOAccount,
    getIsSSOVPNOnlyAccount,
} from '@proton/shared/lib/keys/accountType';

import { getCanShowSignInRestriction } from '../signInRestriction/helpers';

/**
 * Who can open each Security subpage and Data and privacy section. One place for the rules, read by the account
 * settings, the VPN settings (both through `@proton/settings`) and the VPN navigation (`@proton/vpn`, which
 * `@proton/settings` depends on, so it can't import them from there).
 */
export const getSecuritySubpagesAvailability = ({
    app,
    user,
    addresses,
}: {
    /** The app showing the settings */
    app: APP_NAMES;
    user: UserModel;
    addresses: Address[] | undefined;
}) => {
    // VPN-only SSO accounts have no Proton credentials to protect, monitor or revoke
    const isSSOVPNOnly = getIsSSOVPNOnlyAccount(user);

    return {
        signInRestriction: getCanShowSignInRestriction({ user, addresses }),
        // 2FA for SSO users is handled by their identity provider, except in the VPN settings, which offer it to global
        // SSO accounts as on their Account and password page
        twoFactor: app === APPS.PROTONVPN_SETTINGS ? !isSSOVPNOnly : !user.Flags.sso,
        sentinel: !isSSOVPNOnly,
        breaches: !isSSOVPNOnly,
        // Global SSO accounts manage their devices here; they also see sessions
        devices: getIsGlobalSSOAccount(user),
        sessions: !isSSOVPNOnly,
        logs: !isSSOVPNOnly,
    };
};

/** Data and privacy › Third-party apps and services: video conferencing integrations, when the organization allows them */
export const getIsVideoConferencingSettingAvailable = ({
    isFeatureEnabled,
    user,
    organization,
}: {
    /** Whether a video conferencing integration (Zoom, Proton Meet) is enabled for this app */
    isFeatureEnabled: boolean;
    user: UserModel;
    organization: OrganizationExtended | undefined;
}) =>
    isFeatureEnabled &&
    !getIsExternalAccount(user) &&
    (Boolean(organization?.Settings.VideoConferencingEnabled) || !user.hasPaidMail);
