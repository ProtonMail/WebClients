// @ts-ignore: raw CSS strings, loaded by proton-pack's css loader
import lumoDarkTheme from '@proton/colors/themes/dist/lumo-dark.theme.css';
// @ts-ignore
import lumoLightTheme from '@proton/colors/themes/dist/lumo-light.theme.css';
// @ts-ignore
import lumoDarkTokens from '@proton/lumo-ui/styles/themes/lumo-dark.raw.scss';
// @ts-ignore
import lumoLightTokens from '@proton/lumo-ui/styles/themes/lumo-light.raw.scss';

const STYLE_ATTRIBUTE = 'data-translate-theme-style';

/** The `<style>` sits at the end of `<body>` so it wins over the default Proton theme. */
const applyTheme = (isDark: boolean) => {
    let element = document.querySelector<HTMLStyleElement>(`style[${STYLE_ATTRIBUTE}]`);
    if (!element) {
        element = document.createElement('style');
        element.setAttribute(STYLE_ATTRIBUTE, '');
        document.body.appendChild(element);
    }
    element.textContent = isDark
        ? `${lumoDarkTheme.toString()}\n${lumoDarkTokens.toString()}`
        : `${lumoLightTheme.toString()}\n${lumoLightTokens.toString()}`;
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
};

export const initTheme = () => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    applyTheme(query.matches);
    query.addEventListener('change', (event) => applyTheme(event.matches));
};
