import path from 'path';
import webpack, { type Configuration } from 'webpack';

import { type WebpackEnvArguments, getWebpackOptions } from '@proton/pack/lib/config';
import { getConfig } from '@proton/pack/webpack.config';
import { addDevEntry } from '@proton/pack/webpack/entries';
import { getReactResolve } from '@proton/pack/webpack/react';

import appConfig from './appConfig';
import { ThirdPartyNoticesPlugin } from './licenses/ThirdPartyNoticesPlugin';

const result = (opts: WebpackEnvArguments): Configuration => {
    const webpackOptions = getWebpackOptions(opts, { appConfig });
    const config = getConfig(webpackOptions);

    // HarfBuzz, which sets the text of translated PDFs, has a branch for Node.js that asks for this module.
    // Drive's thumbnail generator works out the type of a file saved to Drive from its name with mime-types, which
    // asks for path.
    config.resolve = {
        ...config.resolve,
        // Translate is on the `react19` catalog
        alias: { ...config.resolve?.alias, ...getReactResolve(__dirname).alias },
        fallback: { ...config.resolve?.fallback, module: false, path: require.resolve('path-browserify') },
    };

    // The Lumo client takes a custom public key from this constant. Left undefined, `typeof LUMO_CUSTOM_PUB_KEY`
    // would look for a global of that name at runtime, which an element with that id could provide: defined as
    // `undefined`, the production key is the only one the build can use.
    config.plugins = [...(config.plugins ?? []), new webpack.DefinePlugin({ LUMO_CUSTOM_PUB_KEY: 'undefined' })];

    // The shared list of themes imports every Proton theme's styles, which come to about 200 KB of the first script.
    // Translate shows only Lumo's light and dark themes (`TranslateThemeProvider` in App.tsx): the others are left out.
    config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(
            /@proton\/colors\/themes\/dist\/(?!lumo-(?:light|dark)\.)[\w-]+\.theme\.css$/,
            path.resolve(__dirname, 'src/app/unusedTheme.theme.css')
        )
    );

    if (webpackOptions.isProduction) {
        config.plugins = [...(config.plugins ?? []), new ThirdPartyNoticesPlugin()];
    }

    if (webpackOptions.appMode === 'standalone') {
        addDevEntry(config);
    }

    if (config.devServer) {
        // Compressing holds back streamed answers until they are complete.
        config.devServer.compress = false;

        // Human verification at /login frames `/captcha` from the page's own origin, which here is this server: send
        // it to Proton's CAPTCHA host, as framable as the /api proxy makes the rest.
        if (webpackOptions.api && Array.isArray(config.devServer.proxy)) {
            config.devServer.proxy.push({
                context: ['/captcha'],
                target: 'https://verify-api.proton.me',
                changeOrigin: true,
                secure: false,
                on: {
                    proxyRes: (proxyRes) => {
                        delete proxyRes.headers['content-security-policy'];
                        delete proxyRes.headers['x-frame-options'];
                    },
                },
            });
        }
    }

    return config;
};

export default result;
