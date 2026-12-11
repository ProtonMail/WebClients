import isEqual from 'lodash/isEqual';

import {
    ThemeFeatureSetting,
    ThemeFontFaceSetting,
    ThemeFontSizeSetting,
    ThemeModeSetting,
    ThemeTypes,
} from './constants';
import { getBrowserDefaultThemeSetting, getParsedBrowserThemeSetting } from './themeSetting';
import { serializeThemeSetting } from './themes';

const themeTypes = Object.values(ThemeTypes).filter((value) => typeof value === 'number');
const modes = [ThemeModeSetting.Auto, ThemeModeSetting.Dark, ThemeModeSetting.Light];

describe('getParsedBrowserThemeSetting', () => {
    it('reads back every theme setting the cookie stores', () => {
        const settings = modes.flatMap((Mode) =>
            themeTypes.flatMap((LightTheme) =>
                themeTypes.map((DarkTheme) => ({ ...getBrowserDefaultThemeSetting(), Mode, LightTheme, DarkTheme }))
            )
        );
        const mismatches = settings.filter(
            (setting) => !isEqual(getParsedBrowserThemeSetting(serializeThemeSetting(setting)), setting)
        );
        expect(mismatches).toEqual([]);
    });

    it('reads back every font size and font face', () => {
        const fontSizes = Object.values(ThemeFontSizeSetting).filter((value) => typeof value === 'number');
        const fontFaces = Object.values(ThemeFontFaceSetting).filter((value) => typeof value === 'number');
        const settings = fontSizes.flatMap((FontSize) =>
            fontFaces.map((FontFace) => ({ ...getBrowserDefaultThemeSetting(), FontSize, FontFace }))
        );
        const mismatches = settings.filter(
            (setting) => !isEqual(getParsedBrowserThemeSetting(serializeThemeSetting(setting)), setting)
        );
        expect(mismatches).toEqual([]);
    });

    it('reads back the features', () => {
        const setting = {
            ...getBrowserDefaultThemeSetting(),
            Mode: ThemeModeSetting.Dark,
            Features: ThemeFeatureSetting.SCROLLBARS_OFF | ThemeFeatureSetting.ANIMATIONS_OFF,
        };
        expect(getParsedBrowserThemeSetting(serializeThemeSetting(setting))).toEqual(setting);
    });

    it('reads the old cookie, which only held the light theme', () => {
        expect(getParsedBrowserThemeSetting(`${ThemeTypes.Snow}`)).toEqual(
            getBrowserDefaultThemeSetting(ThemeTypes.Snow)
        );
    });

    it.each([undefined, '', 'x', '99', 'not-a-valid-theme-cookie'])('falls back to the default for %s', (cookie) => {
        expect(getParsedBrowserThemeSetting(cookie)).toEqual(getBrowserDefaultThemeSetting());
    });
});
