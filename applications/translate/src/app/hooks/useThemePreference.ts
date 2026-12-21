import { useSyncExternalStore } from 'react';

import { getThemePreference, subscribeToThemePreference } from '../providers/theme';

/** Light, dark or as the system is, as chosen in the header. */
export const useThemePreference = () => useSyncExternalStore(subscribeToThemePreference, getThemePreference);
