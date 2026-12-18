import CopyPlugin from 'copy-webpack-plugin';
import fs from 'fs';
import HtmlWebpackPlugin, { type HtmlTagObject } from 'html-webpack-plugin';
import path from 'path';
import webpack from 'webpack';

import { SandboxedLibrariesPlugin } from '@proton/drive/modules/sandbox/webpack/SandboxedLibrariesPlugin';
import { type WebpackEnvArguments, getWebpackOptions } from '@proton/pack/lib/config';
import { addDevEntry, getConfig } from '@proton/pack/webpack.config';
import { getIndexChunks } from '@proton/pack/webpack/entries';
import { getReactResolve } from '@proton/pack/webpack/react';

import appConfig from './appConfig';

/**
 * There are some specific references to Buffer in the drive application,
 * e.g. MimeTypes so it has to be polyfilled
 */
const result = (opts: WebpackEnvArguments): webpack.Configuration => {
    const webpackOptions = getWebpackOptions(opts, { appConfig });
    const config = getConfig(webpackOptions);

    config.plugins = config.plugins || [];

    const htmlPlugin = config.plugins.find((plugin): plugin is HtmlWebpackPlugin => {
        return plugin instanceof HtmlWebpackPlugin;
    });
    if (!htmlPlugin) {
        throw new Error('Missing html plugin');
    }

    config.entry = Object.assign({}, config.entry, {
        ['urls-index']: [path.resolve('./src/app/urls.tsx')],
        // The boot scripts have their own runtime, so they don't wait for the deferred runtime.js
        ['app-boot']: { import: path.resolve('./src/app/appBoot.ts'), runtime: false },
        ['urls-boot']: { import: path.resolve('./src/app/urlsBoot.ts'), runtime: false },
    });

    // The boot scripts set the theme before the first paint: blocking scripts in <head>, before the stylesheets, which a
    // script would otherwise wait for (as Mail's and Account's AppBootInHeadPlugin)
    config.plugins.push({
        apply: (compiler) => {
            compiler.hooks.compilation.tap('BootInHeadPlugin', (compilation) => {
                HtmlWebpackPlugin.getHooks(compilation).alterAssetTagGroups.tap('BootInHeadPlugin', (data) => {
                    const isBoot = (tag: HtmlTagObject) =>
                        tag.tagName === 'script' && /\/(app|urls)-boot\.[^/]*js$/.test(`${tag.attributes.src}`);
                    const tags = [...data.headTags, ...data.bodyTags].filter(isBoot);
                    tags.forEach((tag) => {
                        tag.attributes.defer = false;
                    });
                    data.headTags = [...tags, ...data.headTags.filter((tag) => !isBoot(tag))];
                    data.bodyTags = data.bodyTags.filter((tag) => !isBoot(tag));
                    return data;
                });
            });
        },
    });

    if (webpackOptions.appMode === 'standalone') {
        addDevEntry(config);
    }

    const htmlIndex = config.plugins.indexOf(htmlPlugin);

    const templateParameters = {
        ...htmlPlugin.userOptions.templateParameters,
        defineWebpackConfig: JSON.stringify(webpackOptions.defineWebpackConfig),
        // The static loader: the theme's background, from the boot scripts' data-boot-theme, until ThemeProvider renders
        appBootScreen: fs.readFileSync(path.resolve(__dirname, 'src/app/appBootScreen.html'), 'utf8'),
    };

    config.plugins.splice(
        htmlIndex,
        1,
        new HtmlWebpackPlugin({
            filename: 'index.html',
            template: path.resolve('./src/app.ejs'),
            templateParameters,
            scriptLoading: 'defer',
            inject: true,
            chunks: [...getIndexChunks('index', true), 'app-boot'],
        })
    );

    config.plugins.splice(
        htmlIndex,
        0,
        new HtmlWebpackPlugin({
            filename: 'urls.html',
            template: path.resolve('./src/urls.ejs'),
            templateParameters,
            scriptLoading: 'defer',
            inject: true,
            chunks: [...getIndexChunks('urls-index', true), 'urls-boot'],
        })
    );

    if (config.devServer) {
        config.devServer.historyApiFallback = {
            rewrites: [
                {
                    from: /^\/urls/, // Matches any path starting with `/urls`
                    to: '/urls.html', // Serves `urls.html`
                },
                {
                    from: /assets\/static\/iwad\/game.html/,
                    to: '/assets/static/iwad/game.html', // Serves `game.html` for the IWAD Preview Iframe
                },
                {
                    from: /./, // Matches any other route
                    to: '/index.html', // Serves `index.html`
                },
            ],
        };
    }

    if (config.module?.rules) {
        config.module?.rules.push({
            test: /\.wasm$/,
            type: 'webassembly/async',
        });
        // Override the webassembly/async rule above for this wasm-bindgen output.
        // The WASM binary declares imports under the 'wbg' namespace. There is no 'wbg' file on
        // disk, so webassembly/async would fail trying to resolve it. asset/resource skips
        // static analysis: webpack copies the WASM to the output directory with a hashed URL;
        // it is then fetched by URL and instantiated at runtime.
        config.module?.rules.push({
            test: /proton_foundation_search_bg\.wasm$/,
            type: 'asset/resource',
        });
        // The host transfers this binary to the video sandbox through getAsset().
        config.module?.rules.push({
            test: /proton-stream-ffmpeg\.wasm$/,
            type: 'asset/resource',
        });

        // react-router-dom-v5-compat is React Router 6 behind v5's API: it imports its own react-router, 6, which the
        // app's react-router alias (getReactResolve, 5) would replace
        const v5CompatDir = fs.realpathSync(path.join(__dirname, 'node_modules', 'react-router-dom-v5-compat'));
        config.module.rules.push({
            include: v5CompatDir,
            resolve: {
                alias: {
                    'react-router': path.dirname(
                        require.resolve('react-router/package.json', { paths: [v5CompatDir] })
                    ),
                },
            },
        });
    }

    // Suppress the warning "Critical dependency: require function is used
    // in a way in which dependencies cannot be statically extracted" when
    // Upstream issue, which currently doesn't have a workaround.
    // https://github.com/catdad-experiments/libheif-js/issues/23
    if (!config.ignoreWarnings) {
        config.ignoreWarnings = [{ module: /libheif-js/ }];
    } else if (Array.isArray(config.ignoreWarnings)) {
        config.ignoreWarnings.push({ module: /libheif-js/ });
    }

    return {
        ...config,
        resolve: {
            ...config.resolve,
            alias: {
                // Drive is on the `react19` catalog
                ...getReactResolve(__dirname).alias,
                // zustand is installed once per React version too, and @proton/drive's stores use it: one copy, Drive's
                zustand: fs.realpathSync(path.join(__dirname, 'node_modules', 'zustand')),
            },
            extensions: ['.js', '.tsx', '.ts', '...'], // ... is there to include default extensions for proper building of type script web workers.
            fallback: {
                ...config.resolve?.fallback,
                buffer: require.resolve('buffer'),
                path: require.resolve('path-browserify'),
            },
        },
        plugins: [
            ...config.plugins,
            new webpack.ProvidePlugin({
                Buffer: [require.resolve('buffer'), 'Buffer'],
            }),
            new SandboxedLibrariesPlugin({ hash: webpackOptions.isProduction }),
            new CopyPlugin({
                patterns: [
                    {
                        from: path.resolve(__dirname, '../../packages/raw-images/dist/dcraw.wasm'),
                        to: 'assets/static/dcraw.wasm',
                    },
                    {
                        from: path.resolve(__dirname, '../../packages/raw-images/dist/dcraw.js'),
                        to: 'assets/static/dcraw.js',
                    },
                    {
                        from: path.resolve(__dirname, '../../packages/raw-images/dist/cr3.wasm'),
                        to: 'assets/static/cr3.wasm',
                    },
                    {
                        from: path.resolve(__dirname, '../../packages/raw-images/dist/cr3.js'),
                        to: 'assets/static/cr3.js',
                    },
                    {
                        from: path.resolve(__dirname, '../../packages/file-preview/iwad/index.js'),
                        to: 'assets/static/iwad/index.js',
                    },
                    {
                        from: path.resolve(__dirname, '../../packages/file-preview/iwad/game.js'),
                        to: 'assets/static/iwad/game.js',
                    },
                    {
                        from: path.resolve(__dirname, '../../packages/file-preview/iwad/index.data'),
                        to: 'assets/static/iwad/index.data',
                    },
                    {
                        from: path.resolve(__dirname, '../../packages/file-preview/iwad/index.wasm'),
                        to: 'assets/static/iwad/index.wasm',
                    },
                    {
                        from: path.resolve(__dirname, '../../packages/file-preview/iwad/game.html'),
                        to: 'assets/static/iwad/game.html',
                    },
                ],
            }),
        ],
        experiments: {
            asyncWebAssembly: true,
        },
    };
};

export default result;
