import { ForkType } from '@proton/shared/lib/authentication/fork/constants';
import * as browserUtils from '@proton/shared/lib/helpers/browser';

import { getLoginUrl, getSignupForkUrl } from './useExtensionProbe';

vi.mock('@proton/shared/lib/helpers/browser', async () => ({
    ...(await vi.importActual('@proton/shared/lib/helpers/browser')),
    isSafari: vi.fn(),
}));

describe('useExtensionProbe fork URLs', () => {
    const isSafari = vi.mocked(browserUtils.isSafari);

    beforeEach(() => isSafari.mockReturnValue(false));

    test('login URL requests an independent extension fork without remember me', () => {
        const url = new URL(getLoginUrl('user@example.com'));

        expect(url.pathname).toEqual('/authorize');
        expect(url.searchParams.get('app')).toEqual('proton-pass-extension');
        expect(url.searchParams.get('independent')).toEqual('1');
        expect(url.searchParams.get('remember')).toEqual('2');
        expect(url.searchParams.get('email')).toEqual('user@example.com');
        expect(url.searchParams.has('t')).toBe(false);
    });

    test('login URL omits the email when none is known', () => {
        expect(new URL(getLoginUrl(null)).searchParams.has('email')).toBe(false);
    });

    test('signup URL requests an independent extension signup fork', () => {
        const url = new URL(getSignupForkUrl());

        expect(url.searchParams.get('independent')).toEqual('1');
        expect(url.searchParams.get('remember')).toEqual('2');
        expect(url.searchParams.get('t')).toEqual(ForkType.SIGNUP);
        expect(url.searchParams.has('plan')).toBe(false);
    });

    test('signup URL keeps Safari on the free plan', () => {
        isSafari.mockReturnValue(true);
        expect(new URL(getSignupForkUrl()).searchParams.get('plan')).toEqual('free');
    });
});
