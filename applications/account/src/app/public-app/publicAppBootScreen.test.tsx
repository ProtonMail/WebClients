import { renderToStaticMarkup } from 'react-dom/server';

import AccountLoaderPage from '../AccountLoaderPage';
import { bootScreenStyle } from '../bootScreenStyle';

describe('public.ejs static loader', () => {
    // public.ejs shows this copy of the loader page before the app's code runs. publicBoot.ts marks <html> when the
    // page's theme is dark, and the loader then takes the default dark theme's colours. To update it after changing the
    // loader page or a component it uses, run the test with `-u`.
    it('matches the loader page', async () => {
        const bootScreen = `<style>${bootScreenStyle}</style>${renderToStaticMarkup(<AccountLoaderPage />)}\n`;
        // public.ejs is also a template with {{ }} tags, for the localised pages
        expect(bootScreen).not.toContain('{{');
        await expect(bootScreen).toMatchFileSnapshot('./publicAppBootScreen.snap');
    });
});
