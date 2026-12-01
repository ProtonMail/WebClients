import { ACCOUNT_PATHS } from '../accountPaths';
import { getLocalRedirect } from './localRedirect';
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
});
