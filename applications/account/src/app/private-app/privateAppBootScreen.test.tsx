import { renderToStaticMarkup } from 'react-dom/server';

import { NgcContext } from '@proton/theme/NgcThemeProvider';

import { bootScreenStyle as style } from '../bootScreenStyle';
import PrivateAppLoaderPage from './PrivateAppLoaderPage';

/**
 * The loader page in the NGC uplift's layout, which also draws the classic one: its canvas classes only take effect
 * under data-ngc, which privateBoot.ts sets on the settings of an app that last had the uplift.
 */
const renderLoaderPage = () => {
    return renderToStaticMarkup(
        <NgcContext.Provider value>
            <PrivateAppLoaderPage />
        </NgcContext.Provider>
    );
};

describe('private.ejs static loader', () => {
    // private.ejs shows this copy of the loader page before the app's code runs. privateBoot.ts marks <html> when the
    // user's theme is dark, and the skeleton then takes the default dark theme's colours, and when the settings' app
    // had the NGC uplift. To update it after changing the loader page or a component it uses, run the test with `-u`.
    it('matches the loader page', async () => {
        // ui-standard resolves the theme's optional values (--canvas-padding…) here, where the scoped style sets them
        const loaderPage = `<div class="ui-standard h-full">${renderLoaderPage()}</div>`;
        await expect(`<style>${style}</style>${loaderPage}\n`).toMatchFileSnapshot('./privateAppBootScreen.snap');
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
