import browserslist from 'browserslist';
import type { IncomingMessage } from 'http';
import path from 'path';
import type { Configuration } from 'webpack';
import 'webpack-dev-server';
// @ts-ignore
import { parseResource } from 'webpack/lib/util/identifier';

import type { WebpackOptions } from './lib/interface';
import getAssetsLoaders from './webpack/assets.loader';
import getCssLoaders from './webpack/css.loader';
import { getEntries } from './webpack/entries';
import * as jsBabelLoader from './webpack/js.loader';
import * as jsSwcLoader from './webpack/js.loader.swc';
import getOptimizations from './webpack/optimization';
import getPlugins from './webpack/plugins';
import { getReadinessSetupMiddlewares } from './webpack/readiness';

export { addDevEntry } from './webpack/entries';

export const getConfig = (webpackOptions: WebpackOptions): Configuration => {
    // This folder is separate from the assets folder because they are special assets which get served through
    // a long-term storage
    const assetsFolder = 'assets/static';

    // The webpack target resolves the env section straight from the root .browserslistrc (see `target`
    // below). The babel/css loaders need the query, so read it from the same env to keep them in sync,
    // unless an app supplied an explicit override. (webpack only accepts an env name or config path in
    // `browserslist:<...>`, not a raw query, once a .browserslistrc is discoverable.)
    // Pass the query, not the browsers it resolves to: the loaders resolve it with their own copies of
    // browserslist, and one with older data throws on a newer version ("Unknown version 152 of edge").
    const browserslistQuery =
        webpackOptions.browserslist ??
        (
            browserslist.loadConfig({ path: process.cwd(), env: webpackOptions.browserslistEnv }) ??
            browserslist.defaults
        ).join(', ');
    const loaderOptions = { ...webpackOptions, browserslist: browserslistQuery };

    return {
        bail: webpackOptions.isProduction,
        devServer: {
            allowedHosts: 'all',
            client: {
                overlay: {
                    errors: webpackOptions.overlayErrors,
                    runtimeErrors: webpackOptions.overlayRuntimeErrors,
                    warnings: webpackOptions.overlayWarnings,
                },
                webSocketURL: 'auto://0.0.0.0:0/ws',
            },
            compress: true,
            devMiddleware: {
                publicPath: webpackOptions.publicPath,
                stats: 'minimal',
            },
            historyApiFallback: {
                index: webpackOptions.publicPath,
            },
            hot: !webpackOptions.isProduction,
            setupMiddlewares: getReadinessSetupMiddlewares(),
            webSocketServer: 'ws',
            ...(webpackOptions.api && {
                proxy: [
                    {
                        changeOrigin: true,
                        context: ['/api', '/internal-api'],
                        // webpack-dev-server 6 bundles http-proxy-middleware 4, which replaced the
                        // top-level `on<Event>` handlers with the `on` map. Unknown top-level options
                        // are ignored without a warning, so leaving `onProxyRes` here would silently
                        // keep CSP/X-Frame-Options and the `secure`/`samesite`/`domain` cookie flags.
                        on: {
                            proxyRes: (proxyRes: IncomingMessage) => {
                                delete proxyRes.headers['content-security-policy'];
                                delete proxyRes.headers['x-frame-options'];
                                proxyRes.headers['set-cookie'] = proxyRes.headers['set-cookie']?.map((cookies) =>
                                    cookies
                                        .split('; ')
                                        .filter((cookie) => {
                                            return !/(secure$|samesite=|domain=)/i.test(cookie);
                                        })
                                        .join('; ')
                                );
                            },
                        },
                        secure: false,
                        target: webpackOptions.api,
                        ws: true,
                    },
                ],
            }),
        },
        devtool: webpackOptions.isProduction ? 'source-map' : 'cheap-module-source-map',
        entry: getEntries(webpackOptions.handleSupportAndErrors),
        experiments: { asyncWebAssembly: true },
        mode: webpackOptions.isProduction ? 'production' : 'development',
        module: {
            rules: [
                ...(webpackOptions.babelLoader
                    ? jsBabelLoader.getJsLoaders(loaderOptions)
                    : jsSwcLoader.getJsLoaders(loaderOptions)),
                ...getCssLoaders(loaderOptions),
                ...getAssetsLoaders(),
            ],
            parser: { javascript: { exportsPresence: 'error' } }, // Make missing exports an error instead of warning
        },
        optimization: getOptimizations(webpackOptions),
        output: {
            assetModuleFilename: (data) => {
                const { path: file } = parseResource(data?.filename || '');
                const ext = path.extname(file);
                const base = path.basename(file);
                const name = base.slice(0, base.length - ext.length);
                if (name.includes('.var')) {
                    const replacedNamed = name.replace('.var', '-var');
                    return `${assetsFolder}/${replacedNamed}.[hash][ext]`;
                }
                return `${assetsFolder}/[name].[hash][ext]`;
            },
            chunkFilename: (pathData) => {
                const result = webpackOptions.isProduction
                    ? `${assetsFolder}/[name].[contenthash:8].chunk.js`
                    : `${assetsFolder}/[name].chunk.js`;
                const chunkName = pathData?.chunk?.name;
                if (chunkName && (chunkName.startsWith('date-fns/') || chunkName.startsWith('locales/'))) {
                    // @ts-ignore
                    const strippedChunkName = chunkName.replaceAll(/-index-js|-json/g, '');
                    return result.replace('[name]', strippedChunkName);
                }
                // Drive need static URL for transpiled SW
                // Must not be versioned
                // https://web.dev/learn/pwa/service-workers/#update
                if (chunkName && chunkName.startsWith('downloadSW')) {
                    return `[name].js`;
                }
                return result;
            },
            crossOriginLoading: 'anonymous',
            filename: webpackOptions.isProduction
                ? `${assetsFolder}/[name].[contenthash:8].js`
                : `${assetsFolder}/[name].js`,
            publicPath: webpackOptions.publicPath,
        },
        plugins: getPlugins({
            ...webpackOptions,
            cssName: webpackOptions.isProduction
                ? `${assetsFolder}/[name].[contenthash:8].css`
                : `${assetsFolder}/[name].css`,
        }),
        resolve: {
            extensions: ['.js', '.tsx', '.ts'],
            fallback: {
                assert: false,
                buffer: false,
                child_process: false,
                crypto: false,
                fs: false,
                iconv: false,
                os: false,
                path: false,
                punycode: false,
                stream: false,
            },
        },
        target: `browserslist:${webpackOptions.browserslistEnv}`,
        watchOptions: {
            aggregateTimeout: 600,
            ignored: /dist|node_modules|locales|\.(gif|jpeg|jpg|ico|png|svg)/,
        },
    };
};
