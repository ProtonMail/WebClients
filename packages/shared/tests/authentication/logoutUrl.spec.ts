import { utf8StringToUint8Array } from '@protontech/crypto/utils';

import { AccessType } from '../../lib/authentication/accessType';
import type { SignoutActionOptions, SignoutUserData } from '../../lib/authentication/logoutInterface';
import { getLogoutURL, getStandaloneLogoutURL, parseLogoutURL } from '../../lib/authentication/logoutUrl';
import type { APP_NAMES } from '../../lib/constants';
import { APPS } from '../../lib/constants';

const getOptions = (users: SignoutUserData[]): SignoutActionOptions => ({
    type: 'all',
    reason: 'signout',
    clearDeviceRecovery: false,
    sessions: [],
    users,
});

const getSerialized = (users: SignoutUserData[]) => {
    const url = new URL(getStandaloneLogoutURL({ appName: APPS.PROTONMAIL, options: getOptions(users) }));
    const sessions = new URLSearchParams(url.hash.slice(1)).get('sessions');
    return JSON.parse(new TextDecoder().decode(Uint8Array.fromBase64(sessions!, { alphabet: 'base64url' })));
};

const parseSerialized = (sessions: object[]) => {
    const encoded = utf8StringToUint8Array(JSON.stringify(sessions)).toBase64({
        alphabet: 'base64url',
        omitPadding: true,
    });
    return parseLogoutURL(new URL(`https://account.proton.me/switch?reason=signout#sessions=${encoded}`)).sessions;
};

describe('serializing a signout', () => {
    it('sends the local id and nothing else that identifies the session', () => {
        expect(getSerialized([{ id: 'user-1', localID: 4 }])).toEqual([{ l: 4, id: 'user-1' }]);
    });

    it('does not send an access type, which would read as self access to a client using it', () => {
        expect(getSerialized([{ id: 'user-1', localID: 4 }])[0]).not.toHaveProperty('a');
    });

    it('round-trips the local id', () => {
        expect(parseSerialized(getSerialized([{ id: 'user-1', localID: 4 }]))).toEqual([{ id: 'user-1', localID: 4 }]);
    });
});

describe('parsing a signout from a client that predates the local id', () => {
    it.each([AccessType.Self, AccessType.AdminAccess, AccessType.EmergencyAccess, AccessType.Msp])(
        'reads the access type %i as sent, without widening it to a mask',
        (a) => {
            expect(parseSerialized([{ id: 'user-1', a }])).toEqual([{ id: 'user-1', accessType: a }]);
        }
    );

    it.each([
        [true, AccessType.Self],
        [false, AccessType.AdminAccess],
    ])('reads the pre-accessType shape with s=%s', (s, accessType) => {
        expect(parseSerialized([{ id: 'user-1', s, a: 0 }])).toEqual([{ id: 'user-1', accessType }]);
    });

    it('prefers a local id over an access type sent with it', () => {
        expect(parseSerialized([{ id: 'user-1', a: AccessType.Msp, l: 4 }])).toEqual([{ id: 'user-1', localID: 4 }]);
    });

    it('falls back to self access for an unrecognised value', () => {
        expect(parseSerialized([{ id: 'user-1', a: 99 }])).toEqual([{ id: 'user-1', accessType: AccessType.Self }]);
    });

    it('ignores a local id that is not a number', () => {
        expect(parseSerialized([{ id: 'user-1', a: AccessType.AdminAccess, l: 'nonsense' }])).toEqual([
            { id: 'user-1', accessType: AccessType.AdminAccess },
        ]);
    });
});

describe('returning to the app after a signout', () => {
    const getReturnUrl = (hash: string) =>
        parseLogoutURL(new URL(`https://account.proton.me/switch?reason=signout#${hash}`)).returnUrl;

    const getLogoutUrl = (appName: APP_NAMES, logoutRedirectUrl?: string) =>
        new URL(getLogoutURL({ appName, options: { ...getOptions([]), logoutRedirectUrl } }));

    it("returns to the redirect url's path on the app's host, without the local id", () => {
        const url = new URL(
            parseLogoutURL(getLogoutUrl(APPS.PROTONMEET, 'https://meet.proton.me/u/1/join?a=1#pwd')).returnUrl!
        );
        expect(url.hostname.startsWith('meet.')).toBe(true);
        expect(`${url.pathname}${url.search}${url.hash}`).toBe('/join?a=1#pwd');
    });

    it('returns to the app, not to the product it shares with another app', () => {
        const url = new URL(parseLogoutURL(getLogoutUrl(APPS.PROTONTRANSLATE, '/')).returnUrl!);
        expect(url.hostname.startsWith('translate.')).toBe(true);
    });

    it('keeps the path out of the query, which reaches the server', () => {
        const url = getLogoutUrl(APPS.PROTONMEET, '/join#pwd');
        expect(url.search).not.toContain('join');
        expect(url.search).not.toContain('pwd');
        // The sessions to sign out of are still sent next to it
        expect(new URLSearchParams(url.hash.slice(1)).has('sessions')).toBe(true);
    });

    it('sends nothing without a redirect url', () => {
        const url = getLogoutUrl(APPS.PROTONMEET);
        expect(url.hash).not.toContain('returnUrl');
        expect(parseLogoutURL(url).returnUrl).toBeUndefined();
    });

    it("keeps a path that looks like another host on the app's host", () => {
        const url = new URL(getReturnUrl('app=proton-meet&returnUrl=%252F%252Fevil.com')!);
        expect(url.hostname.startsWith('meet.')).toBe(true);
    });

    it.each([
        ['an app that is not forkable', 'app=evil&returnUrl=%252F'],
        ['an app without its own host', `app=${APPS.PROTONPASSBROWSEREXTENSION}&returnUrl=%252F`],
        ['an absolute url', 'app=proton-meet&returnUrl=https%253A%252F%252Fevil.com'],
        ['no return url', 'app=proton-meet'],
        ['no app', 'returnUrl=%252F'],
    ])('does not return for %s', (_, hash) => {
        expect(getReturnUrl(hash)).toBeUndefined();
    });
});
