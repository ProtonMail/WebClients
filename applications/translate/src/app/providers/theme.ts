import type { ThemePreference } from '../lib/themePreference';
import {
    THEME_STORAGE_KEY,
    isDarkTheme,
    loadThemePreference,
    parseThemePreference,
    saveThemePreference,
} from '../lib/themePreference';

// @ts-ignore: raw CSS strings, loaded by proton-pack's css loader
import lumoDarkTheme from '@proton/colors/themes/dist/lumo-dark.theme.css';
// @ts-ignore
import lumoLightTheme from '@proton/colors/themes/dist/lumo-light.theme.css';
// @ts-ignore
import lumoDarkTokens from '@proton/lumo-ui/styles/themes/lumo-dark.raw.scss';
// @ts-ignore
import lumoLightTokens from '@proton/lumo-ui/styles/themes/lumo-light.raw.scss';

const STYLE_ATTRIBUTE = 'data-translate-theme-style';

/**
 * The `<style>` sits at the end of `<body>` so it wins over the default Proton theme. The root's attribute picks
 * Translate's own colours (`index.scss`).
 */
type ShownTheme = 'light' | 'dark';

const applyTheme = (theme: ShownTheme) => {
    let element = document.querySelector<HTMLStyleElement>(`style[${STYLE_ATTRIBUTE}]`);
    if (!element) {
        element = document.createElement('style');
        element.setAttribute(STYLE_ATTRIBUTE, '');
        document.body.appendChild(element);
    }
    element.textContent =
        theme === 'dark'
            ? `${lumoDarkTheme.toString()}\n${lumoDarkTokens.toString()}`
            : `${lumoLightTheme.toString()}\n${lumoLightTokens.toString()}`;
    document.documentElement.style.colorScheme = theme;
    document.documentElement.dataset.translateTheme = theme;
};

let preference: ThemePreference = 'system';
let shown: ShownTheme = 'light';
let systemQuery: MediaQueryList | undefined;
const listeners = new Set<() => void>();

const update = () => {
    shown = isDarkTheme(preference, systemQuery?.matches ?? false) ? 'dark' : 'light';
    applyTheme(shown);
    listeners.forEach((listener) => listener());
};

export const getThemePreference = () => preference;

export const getShownTheme = () => shown;

export const setThemePreference = (next: ThemePreference) => {
    preference = next;
    saveThemePreference(next);
    update();
};

export const subscribeToThemePreference = (listener: () => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

/** Light or dark as chosen in the header, by default as the system is, and following it then. */
export const initTheme = () => {
    preference = loadThemePreference();
    systemQuery = window.matchMedia('(prefers-color-scheme: dark)');
    update();
    systemQuery.addEventListener('change', () => {
        if (preference === 'system') {
            update();
        }
    });
    // A choice made in another tab
    window.addEventListener('storage', (event) => {
        if (event.key === THEME_STORAGE_KEY) {
            preference = parseThemePreference(event.newValue);
            update();
        }
    });
};
