import { ThemeModeSetting, ThemeTypes } from '@proton/theme/constants';

import { getThemeFromLocation } from './getThemeFromLocation';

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
