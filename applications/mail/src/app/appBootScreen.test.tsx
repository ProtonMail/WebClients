import { renderToStaticMarkup } from 'react-dom/server';

import { readFileSync } from 'fs';
import { join } from 'path';

import { APPS } from '@proton/shared/lib/constants';
import NgcThemeProvider from '@proton/theme/NgcThemeProvider';

import AppLoaderPage from './AppLoaderPage';

/**
 * A theme's stylesheet, compressed, with its selectors (`:root`, `.ui-standard`, `.ui-prominent`…) scoped under the
 * loader of the `<html>` that `html` matches. The NGC uplift's values, under `:root[data-ngc]`, keep that attribute
 * on `<html>`, where appBoot.ts sets it.
 */
const getScopedThemeStyle = (theme: string, html: string) => {
    const scope = `${html} .app-root-loader`;
    return readFileSync(join(__dirname, `../../../../packages/colors/themes/dist/${theme}.theme.css`), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\s*([{},;])\s*/g, '$1')
        .replace(/:\s+/g, ':')
        .replace(/:root\[data-ngc\]/g, `${html}[data-ngc] .app-root-loader`)
        .replace(/:root/g, scope)
        .replace(/(^|[},])(\.ui-[\w-]+)/g, `$1${scope} $2`)
        .trim();
};

const style = [
    getScopedThemeStyle('duotone', 'html:not([data-boot-theme="dark"])'),
    getScopedThemeStyle('carbon', 'html[data-boot-theme="dark"]'),
].join('');

/**
 * The loader page in the NGC uplift's layout, which also draws the classic one: its canvas classes only take effect
 * under data-ngc, which appBoot.ts sets when Mail last had the uplift.
 *
 * To keep the page small, each icon path is drawn once and its copies refer to it (the row items' stars were a fifth
 * of the page), and the skeletons drop their test id: e2e tests find this loader by its "Loading" text.
 */
const renderLoaderPage = () => {
    document.cookie = `NgcUplift=${APPS.PROTONMAIL}`;
    const ids = new Map<string, string>();
    return renderToStaticMarkup(
        <NgcThemeProvider appName={APPS.PROTONMAIL}>
            <AppLoaderPage />
        </NgcThemeProvider>
    )
        .replaceAll(' data-testid="skeleton-loader"', '')
        .replace(/<path ([^>]*)><\/path>/g, (path, attributes) => {
            const id = ids.get(path);
            if (id) {
                return `<use href="#${id}"></use>`;
            }
            const newId = `mail-boot-path-${ids.size}`;
            ids.set(path, newId);
            return `<path id="${newId}" ${attributes}></path>`;
        });
};

describe('app.ejs static loader', () => {
    // app.ejs shows this copy of the loader page before the app's code runs. appBoot.ts marks <html> when the user's
    // theme is dark, and the skeleton then takes the default dark theme's colours, and when Mail had the NGC uplift.
    // To update it after changing the loader page or a component it uses, run the test with `-u`.
    it('matches the loader page', async () => {
        // ui-standard resolves the theme's optional values (--canvas-padding…) here, where the scoped style sets them
        const loaderPage = `<div class="ui-standard h-full">${renderLoaderPage()}</div>`;
        await expect(`<style>${style}</style>${loaderPage}\n`).toMatchFileSnapshot('./appBootScreen.snap');
    });

    it('keeps the theme styles inside the loader', () => {
        const selectors = style
            .replace(/\{[^{}]*\}/g, '')
            .split(',')
            .filter(Boolean);
        expect(selectors.length).toBeGreaterThan(0);
        expect(selectors.filter((selector) => !selector.includes(' .app-root-loader'))).toEqual([]);
    });
});
