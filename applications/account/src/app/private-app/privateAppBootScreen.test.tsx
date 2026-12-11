import { renderToStaticMarkup } from 'react-dom/server';

import { readFileSync } from 'fs';
import { join } from 'path';

import PrivateAppLoaderPage from './PrivateAppLoaderPage';

/** A theme's stylesheet, compressed, with its selectors (`:root`, `.ui-standard`, `.ui-prominent`…) scoped under `scope` */
const getScopedThemeStyle = (theme: string, scope: string) =>
    readFileSync(join(__dirname, `../../../../../packages/colors/themes/dist/${theme}.theme.css`), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\s*([{},;])\s*/g, '$1')
        .replace(/:\s+/g, ':')
        .replace(/:root/g, scope)
        .replace(/(^|[},])(\.ui-[\w-]+)/g, `$1${scope} $2`)
        .trim();

const style = [
    getScopedThemeStyle('duotone', 'html:not([data-boot-theme="dark"]) .app-root-loader'),
    getScopedThemeStyle('carbon', 'html[data-boot-theme="dark"] .app-root-loader'),
].join('');

describe('private.ejs static loader', () => {
    // private.ejs shows this copy of the loader page before the app's code runs. privateBoot.ts marks <html> when the
    // user's theme is dark, and the skeleton then takes the default dark theme's colours. To update it after changing
    // the loader page or a component it uses, run the test with `-u`.
    it('matches the loader page', async () => {
        await expect(`<style>${style}</style>${renderToStaticMarkup(<PrivateAppLoaderPage />)}\n`).toMatchFileSnapshot(
            './privateAppBootScreen.snap'
        );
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
