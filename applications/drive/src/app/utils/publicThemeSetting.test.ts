import { ThemeModeSetting, ThemeTypes } from '@proton/theme/constants';
import { getStoredThemeString } from '@proton/theme/themeCookieStorage';

import { getPublicThemeSetting } from './publicThemeSetting';

vi.mock('@proton/theme/themeCookieStorage', () => ({ getStoredThemeString: vi.fn() }));

const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '');

describe('getPublicThemeSetting', () => {
    it('follows the OS with Snow and Carbon without a stored theme', () => {
        vi.mocked(getStoredThemeString).mockReturnValue(undefined);
        expect(getPublicThemeSetting()).toMatchObject({
            Mode: ThemeModeSetting.Auto,
            LightTheme: ThemeTypes.Snow,
            DarkTheme: ThemeTypes.Carbon,
        });
    });

    it('keeps the stored mode and dark theme, with Snow as the light theme', () => {
        vi.mocked(getStoredThemeString).mockReturnValue(
            encode({ Mode: ThemeModeSetting.Dark, LightTheme: ThemeTypes.Duotone, DarkTheme: ThemeTypes.Monokai })
        );
        expect(getPublicThemeSetting()).toMatchObject({
            Mode: ThemeModeSetting.Dark,
            LightTheme: ThemeTypes.Snow,
            DarkTheme: ThemeTypes.Monokai,
        });
    });

    it('keeps a stored light mode', () => {
        vi.mocked(getStoredThemeString).mockReturnValue(`${ThemeTypes.Duotone}`);
        expect(getPublicThemeSetting()).toMatchObject({ Mode: ThemeModeSetting.Light, LightTheme: ThemeTypes.Snow });
    });
});
