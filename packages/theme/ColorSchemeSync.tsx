import { useLayoutEffect } from 'react';

import { useTheme } from './ThemeProvider';

/**
 * Declares the color scheme of the active theme, so Safari doesn't repaint the light theme dark when the OS is in dark mode.
 */
const ColorSchemeSync = () => {
    const theme = useTheme();
    const colorScheme = theme.information.dark ? 'only dark' : 'only light';

    useLayoutEffect(() => {
        let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
        if (!meta) {
            meta = document.createElement('meta');
            meta.name = 'color-scheme';
            document.head.appendChild(meta);
        }
        meta.content = colorScheme;
    }, [colorScheme]);

    return null;
};

export default ColorSchemeSync;
