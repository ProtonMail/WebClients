import { ThemeModeSetting, ThemeTypes } from '@proton/theme/constants';

import { getHasDarkSignupLayout, getThemeFromLocation } from './getThemeFromLocation';

const getTheme = (url: string) => {
    const location = new URL(url, 'https://account.proton.me') as unknown as Location;
    return getThemeFromLocation(location, new URLSearchParams(location.search));
};

const spacesAuto = { LightTheme: ThemeTypes.Storefront, DarkTheme: ThemeTypes.Carbon, Mode: ThemeModeSetting.Auto };

describe('getThemeFromLocation', () => {
    it.each(['/spaces', '/spaces/', '/spaces/signup', '/spaces/signup/'])('follows the system theme on %s', (url) => {
        expect(getTheme(url)).toEqual(spacesAuto);
    });

    it('forces dark on Spaces with ?theme=dark', () => {
        expect(getTheme('/spaces/?theme=dark')).toEqual({ ...spacesAuto, Mode: ThemeModeSetting.Dark });
    });
});

describe('getHasDarkSignupLayout', () => {
    const getHasDarkLayout = (url: string) => getHasDarkSignupLayout(new URL(url, 'https://account.proton.me'));

    it.each([
        '/business/signup',
        '/signup/business',
        '/calendar/signup/business',
        '/meet/signup/business',
        '/mail/signup/business/',
        '/business-referral',
        '/mail/signup?theme=dark',
    ])('is true on %s', (url) => {
        expect(getHasDarkLayout(url)).toBe(true);
    });

    it.each(['/mail/signup', '/signup?plan=visionary2022', '/login', '/spaces?theme=dark', '/wallet/signup'])(
        'is false on %s',
        (url) => {
            expect(getHasDarkLayout(url)).toBe(false);
        }
    );
});
