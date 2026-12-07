import { APPS } from '@proton/shared/lib/constants';

import { getIsNgc } from './NgcFlagSync';

const flags = { uplift: true, mail: true, calendar: true, drive: true };

describe('getIsNgc', () => {
    it.each([APPS.PROTONMAIL, APPS.PROTONCALENDAR, APPS.PROTONDRIVE])('is on in %s with all the flags on', (app) => {
        expect(getIsNgc(app, flags)).toBe(true);
    });

    it('needs the master flag', () => {
        expect(getIsNgc(APPS.PROTONMAIL, { ...flags, uplift: false })).toBe(false);
    });

    it('needs the flag of the app, not the one of another app', () => {
        const none = { uplift: true, mail: false, calendar: false, drive: false };

        expect(getIsNgc(APPS.PROTONMAIL, { ...none, calendar: true, drive: true })).toBe(false);
        expect(getIsNgc(APPS.PROTONMAIL, { ...none, mail: true })).toBe(true);
        expect(getIsNgc(APPS.PROTONCALENDAR, { ...none, mail: true })).toBe(false);
        expect(getIsNgc(APPS.PROTONDRIVE, { ...none, drive: true })).toBe(true);
    });

    it('is off outside of Mail, Calendar and Drive', () => {
        expect(getIsNgc(undefined, flags)).toBe(false);
    });
});
