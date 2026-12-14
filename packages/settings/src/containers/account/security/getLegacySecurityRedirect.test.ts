import type { Address } from '@proton/shared/lib/interfaces/Address';
import { buildUser } from '@proton/shared/testing/buildUser';

import { type AccountRouterParamsOverrides, buildAccountRouterParams } from '../../../testing/buildAccountRouterParams';
import { getAccountAppRoutes } from '../routes';
import { getLegacySecurityRedirect } from './getLegacySecurityRedirect';

// Settings embedded in another app are prefixed with that app, e.g. /mail/security
const PATH = '/mail';

const getRedirect = (hash: string, overrides: AccountRouterParamsOverrides = {}, search = '') => {
    const { security, dataPrivacy } = getAccountAppRoutes(buildAccountRouterParams(overrides)).routes;
    return getLegacySecurityRedirect({ hash, search, path: PATH, security, dataPrivacy });
};

const globalSsoUser = buildUser({ Flags: { ...buildUser().Flags, sso: true }, Keys: buildUser().Keys });
const vpnOnlySsoUser = buildUser({ Flags: { ...buildUser().Flags, sso: true }, Keys: [] });

describe('getLegacySecurityRedirect', () => {
    it.each([
        ['#sentinel', '/mail/security/sentinel'],
        ['#breaches', '/mail/security/breaches'],
        ['#sessions', '/mail/security/sessions'],
        ['#logs', '/mail/security/logs'],
    ])('sends the old %s anchor to its subpage', (hash, pathname) => {
        expect(getRedirect(hash)).toEqual({ pathname });
    });

    it.each([
        ['#privacy', '#data-collection'],
        ['#data-collection', '#data-collection'],
        ['#third-party', '#third-party'],
    ])('sends the old %s anchor to %s on the Data and privacy page', (oldHash, hash) => {
        expect(getRedirect(oldHash)).toEqual({ pathname: '/mail/data-privacy', hash });
    });

    it('sends the old devices anchor to its subpage for global SSO accounts', () => {
        expect(getRedirect('#devices', { user: globalSsoUser })).toEqual({ pathname: '/mail/security/devices' });
    });

    it.each([
        ['no anchor', ''],
        ['a bare #', '#'],
        ['an unknown anchor', '#unknown'],
        ['a group anchor of the overview', '#activity'],
        ['the sign-in group anchor', '#sign-in'],
        ['the threat protection group anchor', '#threat-protection'],
    ])('keeps the overview for %s', (_case, hash) => {
        expect(getRedirect(hash)).toBeUndefined();
    });

    it('sends the old sign-in protection anchor, which was the sign-in restriction section, to that subpage', () => {
        expect(getRedirect('#sign-in-protection')).toEqual({
            pathname: '/mail/security/sign-in-restriction',
        });
    });

    it('keeps the overview for the old sign-in protection anchor when sign-in restriction is not offered', () => {
        // Sign-in restriction needs a choice of identifiers, which a single address doesn't give
        expect(getRedirect('#sign-in-protection', { addresses: [{ ID: 'address' } as Address] })).toBeUndefined();
    });

    it('keeps the overview when the subpage is not available to the user', () => {
        // Devices management is only for global SSO accounts
        expect(getRedirect('#devices')).toBeUndefined();
        // VPN-only SSO accounts have no Sentinel, Dark Web Monitoring, sessions or logs
        expect(getRedirect('#breaches', { user: vpnOnlySsoUser })).toBeUndefined();
        expect(getRedirect('#logs', { user: vpnOnlySsoUser })).toBeUndefined();
    });

    it('still sends Data and privacy anchors there when the user has no Security subpages', () => {
        expect(getRedirect('#privacy', { user: vpnOnlySsoUser })).toEqual({
            pathname: '/mail/data-privacy',
            hash: '#data-collection',
        });
    });

    // Links from outside the app, e.g. the unsubscribe link in Sentinel summary emails, act on the Sentinel page
    it.each(['?sentinel-unsubscribe=true', '?enable-sentinel=true'])('sends %s to the Sentinel subpage', (search) => {
        expect(getRedirect('', {}, search)).toEqual({ pathname: '/mail/security/sentinel' });
    });

    // The same for Dark Web Monitoring alert emails
    it.each(['?dwm-unsubscribe=true', '?dwm-enable=true'])('sends %s to the Dark Web Monitoring subpage', (search) => {
        expect(getRedirect('', {}, search)).toEqual({ pathname: '/mail/security/breaches' });
    });

    it('keeps the overview for Dark Web Monitoring links when the user has no Dark Web Monitoring page', () => {
        expect(getRedirect('', { user: vpnOnlySsoUser }, '?dwm-unsubscribe=true')).toBeUndefined();
    });

    it('keeps the overview for other query parameters', () => {
        expect(getRedirect('', {}, '?utm_source=newsletter')).toBeUndefined();
    });

    it('keeps the overview for Sentinel links when the user has no Sentinel page', () => {
        expect(getRedirect('', { user: vpnOnlySsoUser }, '?sentinel-unsubscribe=true')).toBeUndefined();
    });
});
