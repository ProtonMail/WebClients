import { APPS } from '@proton/shared/lib/constants';

import { getApp, getAppSearchParam, getSessionLimitReturnUrl, getValidatedSessionLimitReturnUrl } from './helper';

describe('getApp', () => {
    it('maps the lumo app param to Lumo', () => {
        expect(getApp({ app: 'lumo' })).toBe(APPS.PROTONLUMO);
    });

    it.each(['lumobasic2026', 'lumo2024', 'lumoultra2026'])('maps the %s plan to Lumo', (plan) => {
        expect(getApp({ app: 'proton-lumo', plan })).toBe(APPS.PROTONLUMO);
    });

    it('maps a Lumo redirect to Lumo', () => {
        expect(getApp({ redirect: 'https://lumo.proton.me' })).toBe(APPS.PROTONLUMO);
    });

    it('keeps the other products', () => {
        expect(getApp({ app: 'mail' })).toBe(APPS.PROTONMAIL);
        expect(getApp({ plan: 'vpn2024' })).toBe(APPS.PROTONVPN_SETTINGS);
        expect(getApp({ plan: 'bundle2022' })).toBe('generic');
    });
});

describe('getAppSearchParam', () => {
    it.each([APPS.PROTONPASS, APPS.PROTONMAIL, APPS.PROTONVPN_SETTINGS, APPS.PROTONDRIVE])(
        'is read back by getApp as %s',
        (app) => {
            expect(getApp({ app: getAppSearchParam(app) })).toBe(app);
        }
    );

    it.each([
        [APPS.PROTONPASSBROWSEREXTENSION, APPS.PROTONPASS],
        [APPS.PROTONEXTENSION, APPS.PROTONPASS],
        [APPS.PROTONVPNBROWSEREXTENSION, APPS.PROTONVPN_SETTINGS],
    ])('uses the plans of the product of %s', (app, productApp) => {
        expect(getApp({ app: getAppSearchParam(app) })).toBe(productApp);
    });

    it('has no value for apps without their own plan selection', () => {
        expect(getAppSearchParam(APPS.PROTONACCOUNT)).toBeUndefined();
    });
});

describe('getValidatedSessionLimitReturnUrl', () => {
    it('keeps the way back to the sign-in at the session limit', () => {
        expect(getValidatedSessionLimitReturnUrl(getSessionLimitReturnUrl(3))).toBe('/?u=3&flow=session-limit');
        expect(getValidatedSessionLimitReturnUrl('/?flow=session-limit&u=3')).toBe('/?u=3&flow=session-limit');
        // Rebuilt from its parts, so nothing else gets through
        expect(getValidatedSessionLimitReturnUrl('/?u=3&flow=session-limit&x=1')).toBe('/?u=3&flow=session-limit');
        expect(getValidatedSessionLimitReturnUrl('/?u=0&flow=session-limit')).toBe('/?u=0&flow=session-limit');
    });

    it.each([
        'https://evil.example/?u=3&flow=session-limit',
        '//evil.example/?u=3&flow=session-limit',
        '/\\evil.example/?u=3&flow=session-limit',
        '/desktop/login?u=3&flow=session-limit',
        '/login?u=3&flow=session-limit',
        '/?u=3',
        '/?u=3&flow=other',
        '/?u=3&flow=session-limit#payload=1',
        '/?u=abc&flow=session-limit',
        '/?u=&flow=session-limit',
        'evil',
        '',
        null,
    ])('drops %s', (redirect) => {
        expect(getValidatedSessionLimitReturnUrl(redirect)).toBeUndefined();
    });
});
