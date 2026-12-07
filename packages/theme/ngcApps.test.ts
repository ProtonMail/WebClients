import { APPS } from '@proton/shared/lib/constants';

import { getNgcApp } from './ngcApps';

describe('getNgcApp', () => {
    it.each([APPS.PROTONMAIL, APPS.PROTONCALENDAR, APPS.PROTONDRIVE])('is the app itself in %s', (app) => {
        expect(getNgcApp(app, '/u/0/inbox')).toBe(app);
    });

    it('is undefined in the other apps', () => {
        expect(getNgcApp(APPS.PROTONPASS, '/u/0')).toBeUndefined();
        expect(getNgcApp(APPS.PROTONVPN_SETTINGS, '/u/0')).toBeUndefined();
    });

    it.each([
        ['/mail/general', APPS.PROTONMAIL],
        ['/calendar/general', APPS.PROTONCALENDAR],
        ['/drive/general', APPS.PROTONDRIVE],
    ])('is the parent app in Account for the settings %s', (pathname, parentApp) => {
        expect(getNgcApp(APPS.PROTONACCOUNT, pathname)).toBe(parentApp);
    });

    it('is undefined in Account for the settings of another app, or outside of any app', () => {
        expect(getNgcApp(APPS.PROTONACCOUNT, '/pass/general')).toBeUndefined();
        expect(getNgcApp(APPS.PROTONACCOUNT, '/dashboard')).toBeUndefined();
    });
});
