import { APPS } from '@proton/shared/lib/constants';

import { getIsStoredNgcApp, getStoredNgcApps, setStoredNgcApp } from './ngcCookieStorage';

const cookies = vi.hoisted(() => ({ store: {} as Record<string, string | undefined> }));

vi.mock('@proton/shared/lib/helpers/cookies', () => ({
    getCookie: (name: string) => cookies.store[name],
    setCookie: ({ cookieName, cookieValue }: { cookieName: string; cookieValue: string | undefined }) => {
        cookies.store[cookieName] = cookieValue || undefined;
    },
}));

describe('ngcCookieStorage', () => {
    beforeEach(() => {
        cookies.store = {};
    });

    it('has no app by default', () => {
        expect(getStoredNgcApps()).toEqual([]);
    });

    it('remembers the apps the uplift applies to', () => {
        setStoredNgcApp(APPS.PROTONMAIL, true);
        setStoredNgcApp(APPS.PROTONDRIVE, true);

        expect(getStoredNgcApps()).toEqual([APPS.PROTONMAIL, APPS.PROTONDRIVE]);
    });

    it('forgets an app, and clears the cookie with the last one', () => {
        setStoredNgcApp(APPS.PROTONMAIL, true);
        setStoredNgcApp(APPS.PROTONDRIVE, true);

        setStoredNgcApp(APPS.PROTONMAIL, false);
        expect(getStoredNgcApps()).toEqual([APPS.PROTONDRIVE]);

        setStoredNgcApp(APPS.PROTONDRIVE, false);
        expect(getStoredNgcApps()).toEqual([]);
        expect(cookies.store.NgcUplift).toBeUndefined();
    });

    it('does not add an app twice', () => {
        setStoredNgcApp(APPS.PROTONMAIL, true);
        setStoredNgcApp(APPS.PROTONMAIL, true);

        expect(getStoredNgcApps()).toEqual([APPS.PROTONMAIL]);
    });

    it('ignores what is not an app of the uplift', () => {
        cookies.store.NgcUplift = `${APPS.PROTONMAIL}.proton-pass.nope`;

        expect(getStoredNgcApps()).toEqual([APPS.PROTONMAIL]);
    });

    it('tells whether one app had the uplift', () => {
        expect(getIsStoredNgcApp(APPS.PROTONMAIL)).toBe(false);

        cookies.store.NgcUplift = `${APPS.PROTONDRIVE}.${APPS.PROTONMAIL}`;
        expect(getIsStoredNgcApp(APPS.PROTONMAIL)).toBe(true);
        expect(getIsStoredNgcApp(APPS.PROTONCALENDAR)).toBe(false);
    });
});
