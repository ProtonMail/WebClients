import type { ReactNode } from 'react';

import { APPS } from '@proton/shared/lib/constants';
import { isElectronApp } from '@proton/shared/lib/helpers/desktop';
import ThemeProvider from '@proton/theme/ThemeProvider';
import { getDefaultThemeSetting } from '@proton/theme/themes';

import { getPublicAppThemeSetting, getShouldPersistTheme } from './getPublicAppThemeSetting';

/** The public pages' theme setting, with the desktop app's own */
export const getThemeSetting = () => getPublicAppThemeSetting(isElectronApp ? getDefaultThemeSetting() : undefined);

export const PublicAppThemeProvider = ({ children }: { children: ReactNode }) => {
    return (
        <ThemeProvider
            appName={APPS.PROTONACCOUNT}
            persist={getShouldPersistTheme()}
            initialThemeSetting={getThemeSetting}
        >
            {children}
        </ThemeProvider>
    );
};
