import HtmlWebpackPlugin, { type HtmlTagObject } from 'html-webpack-plugin';
import { produce, setAutoFreeze } from 'immer';
import { readFileSync } from 'node:fs';
import path from 'path';
import type { Configuration } from 'webpack';
import { ProvidePlugin } from 'webpack';

import { type WebpackEnvArguments, getWebpackOptions } from '@proton/pack/lib/config';
import { addDevEntry, getConfig } from '@proton/pack/webpack.config';
import { getIndexChunks, getSupportedEntry, mergeEntry } from '@proton/pack/webpack/entries';
import { getReactResolve } from '@proton/pack/webpack/react';

import appConfig from './appConfig';

const result = (opts: WebpackEnvArguments): Configuration => {
    const webpackOptions = getWebpackOptions(opts, { appConfig });
    const config = getConfig(webpackOptions);

    setAutoFreeze(false);

    return produce(config, (config) => {
        config.plugins = config.plugins || [];
        config.resolve = config.resolve || {};
        config.resolve.fallback = config.resolve.fallback || {};

        // @ts-ignore
        config.resolve.fallback.buffer = require.resolve('buffer');
        // Drive's thumbnail generator works out a saved attachment's type from its name with mime-types, which needs path
        // @ts-ignore
        config.resolve.fallback.path = require.resolve('path-browserify');
        config.plugins.push(
            new ProvidePlugin({
                // It's required by the lib rfc2047 which is used by mimemessage.js
                // Without it any mimemessage with an attachment including special char will fail
                Buffer: [require.resolve('buffer'), 'Buffer'],
            })
        );

        // Mail is on the `react19` catalog
        config.resolve.alias = {
            ...getReactResolve(__dirname).alias,
            perf_hooks: path.resolve(__dirname, './perf_hooks_polyfill.ts'),
        };

        // The order is important so that the unsupported file is loaded after
        config.entry = mergeEntry(config.entry, {
            ['eo-index']: [path.resolve('./src/app/eo.tsx'), getSupportedEntry()],
            // Sets the theme of app.ejs's static loader before the first paint: its own runtime, so it doesn't wait for
            // the deferred runtime.js, and a blocking script in <head> (AppBootInHeadPlugin)
            ['app-boot']: { import: path.resolve('./src/app/appBoot.ts'), runtime: false },
        });

        // @ts-ignore
        config.devServer.historyApiFallback.rewrites = [{ from: /^\/eo/, to: '/eo.html' }];

        const htmlPlugin = config.plugins.find((plugin): plugin is HtmlWebpackPlugin => {
            return plugin instanceof HtmlWebpackPlugin;
        });
        if (!htmlPlugin) {
            throw new Error('Missing html plugin');
        }
        const htmlIndex = config.plugins.indexOf(htmlPlugin);

        config.plugins.push({
            apply: (compiler) => {
                compiler.hooks.compilation.tap('AppBootInHeadPlugin', (compilation) => {
                    HtmlWebpackPlugin.getHooks(compilation).alterAssetTagGroups.tap('AppBootInHeadPlugin', (data) => {
                        const isAppBoot = (tag: HtmlTagObject) => {
                            return tag.tagName === 'script' && /\/app-boot\.[^/]*js$/.test(`${tag.attributes.src}`);
                        };
                        const tags = data.bodyTags.filter(isAppBoot);
                        tags.forEach((tag) => {
                            tag.attributes.defer = false;
                        });
                        // Before the stylesheets, which a script would otherwise wait for
                        data.headTags = [...tags, ...data.headTags];
                        data.bodyTags = data.bodyTags.filter((tag) => !isAppBoot(tag));
                        return data;
                    });
                });
            },
        });

        if (webpackOptions.appMode === 'standalone') {
            addDevEntry(config);
        }

        // We keep the order because the other plugins have an impact
        // Replace the old html webpackplugin with this
        config.plugins.splice(
            htmlIndex,
            1,
            new HtmlWebpackPlugin({
                filename: 'index.html',
                template: path.resolve('./src/app.ejs'),
                templateParameters: {
                    ...htmlPlugin.userOptions.templateParameters,
                    // The static loader skeleton, kept in sync with the loader page by appBootScreen.test.tsx
                    appBootScreen: readFileSync(path.resolve(__dirname, 'src/app/appBootScreen.snap'), 'utf8'),
                },
                scriptLoading: 'defer',
                chunks: [...getIndexChunks('index'), 'app-boot'],
                inject: 'body',
            })
        );
        // Add another webpack plugin on top
        config.plugins.splice(
            htmlIndex,
            0,
            new HtmlWebpackPlugin({
                filename: 'eo.html',
                template: path.resolve('./src/eo.ejs'),
                templateParameters: htmlPlugin.userOptions.templateParameters,
                scriptLoading: 'defer',
                chunks: getIndexChunks('eo-index'),
                inject: 'body',
            })
        );

        config.experiments = { asyncWebAssembly: true };
    });
};

export default result;
