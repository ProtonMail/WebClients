import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * A theme's stylesheet, compressed, with its selectors (`:root`, `.ui-standard`, `.ui-prominent`…) scoped under the
 * loader of the `<html>` that `html` matches. The NGC uplift's values, under `:root[data-ngc]`, keep that attribute
 * on `<html>`, where privateBoot.ts sets it.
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

/**
 * The theme styles of the static loaders the html pages show before the app's code runs: the default light theme, or
 * the default dark one when the page's boot script (privateBoot.ts, publicBoot.ts) marks <html>. Only for the tests that
 * write the loaders' snapshots.
 */
export const bootScreenStyle = [
    getScopedThemeStyle('duotone', 'html:not([data-boot-theme="dark"])'),
    getScopedThemeStyle('carbon', 'html[data-boot-theme="dark"]'),
].join('');
