import { hasInboxDesktopFeature } from '@proton/desktop/ipcHelpers';

import useIsInboxElectronApp from './useIsInboxElectronApp';

const useShowThemeSelection = () => {
    const { isElectron } = useIsInboxElectronApp();
    return isElectron ? hasInboxDesktopFeature('ThemeSelection') : true;
};

export default useShowThemeSelection;
