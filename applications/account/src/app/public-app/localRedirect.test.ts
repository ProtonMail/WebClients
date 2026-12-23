import { APPS } from '@proton/shared/lib/constants';

import { ACCOUNT_PATHS } from '../accountPaths';
import { getLocalRedirect } from './localRedirect';
import { redirectToAccountSSO } from './sign-in/useSignInMachine';
import { getProductParams } from './signup/searchParams';

const getRedirectPathname = (pathname: string) =>
    getLocalRedirect(
        { pathname, search: '', hash: '', state: undefined },
        getProductParams(pathname, new URLSearchParams())
    )?.location.pathname;

describe('getLocalRedirect', () => {
    it.each([
        ACCOUNT_PATHS.AUTH_DESKTOP,
        ACCOUNT_PATHS.AUTH_DESKTOP_CONSENT,
        ACCOUNT_PATHS.AUTH_EXTENSION,
        ACCOUNT_PATHS.SESSION_LIMIT,
        ACCOUNT_PATHS.AUTHORIZE_REDIRECT_CONSENT,
    ])("doesn't send the sign-in's own page %s to the signed-in app", (pathname) => {
        expect(getRedirectPathname(pathname)).toBe(undefined);
    });

    it.each([
        ['/u/1/mail/dashboard', '/mail/dashboard'],
        ['/u/1/pass', '/pass'],
        ['/dashboard', '/dashboard'],
    ])('sends %s to the signed-in app', (pathname, redirect) => {
        expect(getRedirectPathname(pathname)).toBe(redirect);
    });

    it.each([
        ['/u/0/safety-review/source/email-danger', APPS.PROTONMAIL],
        ['/setup-address', APPS.PROTONMAIL],
        ['/u/0/vpn/safety-review', APPS.PROTONVPN_SETTINGS],
        ['/setup-address-other', undefined],
    ])('skips the app slug only for pages at the root: %s', (pathname, toApp) => {
        const redirect = getLocalRedirect(
            { pathname, search: '', hash: '', state: undefined },
            getProductParams(pathname, new URLSearchParams())
        );
        expect(redirect?.toApp).toBe(toApp);
    });

    /** The account SSO page VPN sends its SSO user to, from the VPN page they opened. */
    const getAccountSSOUrl = (externalRedirect: string) => {
        const assign = vi.fn();
        vi.stubGlobal('location', { ...window.location, assign });
        try {
            redirectToAccountSSO({ externalRedirect, username: 'user@example.com' });
        } finally {
            vi.unstubAllGlobals();
        }
        return new URL(assign.mock.calls[0][0]);
    };

    const getRedirect = (url: URL) =>
        getLocalRedirect(
            { pathname: url.pathname, search: url.search, hash: '', state: undefined },
            getProductParams(url.pathname, url.searchParams)
        );

    it.each(['/tv', '/appletv', '/firetv'])('asks for the account on the VPN TV sign-in %s', (path) => {
        const url = getAccountSSOUrl(path);
        expect(url.searchParams.get('returnUrl')).toBe(encodeURIComponent(`/vpn${path}`));
        expect(getRedirect(url)).toEqual({
            location: { pathname: `/vpn${path}`, search: '', hash: '' },
            toApp: APPS.PROTONVPN_SETTINGS,
            type: 'prompt-login',
        });
    });

    it("doesn't send VPN's other pages back", () => {
        expect(getAccountSSOUrl('/dashboard').search).toBe('?username=user%40example.com&flow=redirect');
    });

    it('still reads the TV page from the legacy continueTo parameter', () => {
        expect(getRedirect(new URL('https://account.proton.me/sso/login?continueTo=/tv'))).toEqual({
            location: { pathname: '/vpn/tv', search: '', hash: '' },
            toApp: APPS.PROTONVPN_SETTINGS,
            type: 'prompt-login',
        });
        expect(getRedirect(new URL('https://account.proton.me/sso/login?continueTo=/dashboard'))).toBe(undefined);
    });
});
