import { APPS } from '@proton/shared/lib/constants';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';
import { UserType } from '@proton/shared/lib/interfaces/User';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { buildUser } from '@proton/shared/testing/buildUser';

import { getIsVideoConferencingSettingAvailable, getSecuritySubpagesAvailability } from './availability';

const regularUser = buildUser();
const withSSO = (keys: unknown[]) =>
    ({ ...regularUser, Flags: { ...regularUser.Flags, sso: true }, Keys: keys }) as unknown as UserModel;
// Signs in through their identity provider, without Proton keys
const vpnOnlySSOUser = withSSO([]);
// Signs in through their identity provider, with Proton keys
const globalSSOUser = withSSO([{ ID: 'key' }]);

const getAvailability = (user: UserModel) =>
    getSecuritySubpagesAvailability({
        app: APPS.PROTONACCOUNT,
        user,
        addresses: [],
    });

describe('getSecuritySubpagesAvailability', () => {
    it('offers every subpage but devices to regular accounts', () => {
        expect(getAvailability(regularUser)).toEqual({
            signInRestriction: true,
            twoFactor: true,
            sentinel: true,
            breaches: true,
            devices: false,
            sessions: true,
            logs: true,
        });
    });

    it('offers devices to global SSO accounts, and leaves 2FA to their identity provider', () => {
        expect(getAvailability(globalSSOUser)).toMatchObject({
            twoFactor: false,
            devices: true,
            sentinel: true,
            sessions: true,
        });
    });

    it('offers nothing to VPN-only SSO accounts, which have no Proton credentials', () => {
        expect(Object.values(getAvailability(vpnOnlySSOUser)).some(Boolean)).toBe(false);
    });

    // The VPN settings' rule, the same as their Account and password page
    it('offers 2FA to global SSO accounts, but not VPN-only ones, in the VPN settings', () => {
        const getTwoFactor = (user: UserModel) =>
            getSecuritySubpagesAvailability({
                app: APPS.PROTONVPN_SETTINGS,
                user,
                addresses: [],
            }).twoFactor;

        expect([regularUser, globalSSOUser, vpnOnlySSOUser].map(getTwoFactor)).toEqual([true, true, false]);
    });
});

describe('getIsVideoConferencingSettingAvailable', () => {
    const organization = (VideoConferencingEnabled: boolean) =>
        ({ Settings: { VideoConferencingEnabled } }) as OrganizationExtended;

    it('needs the feature to be enabled', () => {
        expect(
            getIsVideoConferencingSettingAvailable({
                isFeatureEnabled: false,
                user: regularUser,
                organization: undefined,
            })
        ).toBe(false);
    });

    it('is hidden from external accounts', () => {
        const externalUser = buildUser({ Type: UserType.EXTERNAL });
        expect(
            getIsVideoConferencingSettingAvailable({
                isFeatureEnabled: true,
                user: externalUser,
                organization: undefined,
            })
        ).toBe(false);
    });

    it('follows the organization setting for paid Mail plans', () => {
        const paidUser = buildUser({ hasPaidMail: true });
        expect(
            getIsVideoConferencingSettingAvailable({
                isFeatureEnabled: true,
                user: paidUser,
                organization: organization(false),
            })
        ).toBe(false);
        expect(
            getIsVideoConferencingSettingAvailable({
                isFeatureEnabled: true,
                user: paidUser,
                organization: organization(true),
            })
        ).toBe(true);
    });
});
