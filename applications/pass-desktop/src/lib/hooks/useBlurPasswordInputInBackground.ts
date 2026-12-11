import { useEffect } from 'react';

import { isElectronOnMac } from '@proton/shared/lib/helpers/desktop';

const getFocusedPasswordInput = (): HTMLInputElement | null => {
    const { activeElement } = document;
    return activeElement instanceof HTMLInputElement && activeElement.type === 'password' ? activeElement : null;
};

/** Chromium keeps a focused password input active when the window loses focus,
 * which keeps macOS Secure Input enabled system-wide while the app is in the background. */
export const useBlurPasswordInputInBackground = () => {
    useEffect(() => {
        if (!isElectronOnMac) return;

        let blurred: HTMLInputElement | null = null;

        const onWindowBlur = () => {
            blurred = getFocusedPasswordInput();
            blurred?.blur();
        };

        const onWindowFocus = () => {
            /** A focus trap may have moved focus to its root meanwhile: restore when focus stayed on an ancestor */
            if (blurred?.isConnected && document.activeElement?.contains(blurred)) blurred.focus();
            blurred = null;
        };

        window.addEventListener('blur', onWindowBlur);
        window.addEventListener('focus', onWindowFocus);

        return () => {
            window.removeEventListener('blur', onWindowBlur);
            window.removeEventListener('focus', onWindowFocus);
        };
    }, []);
};
