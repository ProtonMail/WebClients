import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

import { useTheme } from '@proton/theme/ThemeProvider';

import { getThemeSetting } from './PublicAppThemeProvider';

/**
 * Syncs the theme when the location changes (e.g., navigating from login to signup).
 */
export const LocationThemeSync = () => {
    const location = useLocation();
    const theme = useTheme();

    useEffect(() => {
        theme.setThemeSetting(getThemeSetting());
    }, [location.pathname]);

    return null;
};
