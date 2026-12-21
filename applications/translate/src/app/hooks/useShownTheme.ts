import { useSyncExternalStore } from 'react';

import { getShownTheme, subscribeToThemePreference } from '../providers/theme';

/** Light or dark, as the page is drawn: with the System preference, as the system is. */
export const useShownTheme = () => useSyncExternalStore(subscribeToThemePreference, getShownTheme);
