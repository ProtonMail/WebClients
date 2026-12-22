import HtmlWebpackPlugin, { type HtmlTagObject } from 'html-webpack-plugin';
import template from 'lodash/template';
import { readFileSync } from 'node:fs';
import path from 'path';
import type webpack from 'webpack';
import 'webpack-dev-server';

import { type WebpackEnvArguments, getWebpackOptions } from '@proton/pack/lib/config';
import { addDevEntry, getConfig } from '@proton/pack/webpack.config';
import CopyIndexHtmlWebpackPlugin from '@proton/pack/webpack/copy-index-html-webpack-plugin';
import { getIndexChunks, getSupportedEntry } from '@proton/pack/webpack/entries';
import { getReactResolve } from '@proton/pack/webpack/react';

import appConfig from './appConfig';
import type { HrefLang } from './pages/interface';
import { getPages } from './pages/pages';
import type { Parameters } from './src/pages/interface';

const getTemplateParameters = (
    originalTemplateParameters: any,
    hreflangs: HrefLang[],
    shortLocalizedPathname: string,
    parameters: Parameters & { pathname: string }
) => {
    let url = originalTemplateParameters.url;
    const origin = url.replace(/\/$/, '');
    if (parameters.pathname) {
        url = `${origin}${parameters.pathname}`;
    }
    return {
        ...originalTemplateParameters,
        ...parameters,
        url,
        hreflangs: hreflangs.map(({ hreflang, pathname }) => {
            return {
                hreflang,
                href: `${origin}${pathname}${parameters.pathname.replace(shortLocalizedPathname, '')}`,
            };
        }),
    };
};

const result = async (opts: WebpackEnvArguments): Promise<webpack.Configuration> => {
    const webpackOptions = getWebpackOptions(opts, { appConfig });
    const config = getConfig({
        ...webpackOptions,
        /* Ignore CSS order warning since we are managing it manually */
        ignoreCssOrderWarning: true,
    });
    // Account is on the `react19` catalog
    config.resolve = { ...config.resolve, ...getReactResolve(__dirname) };
    const pagePromise = getPages();

    const plugins = config.plugins || [];
    config.plugins = plugins;

    const htmlPlugin = plugins.find((plugin): plugin is HtmlWebpackPlugin => {
        return plugin instanceof HtmlWebpackPlugin;
    });
    if (!htmlPlugin) {
        throw new Error('Missing html plugin');
    }
    const htmlIndex = plugins.indexOf(htmlPlugin);
    const originalTemplateParameters = htmlPlugin.userOptions.templateParameters as { [key: string]: any };
    const privateTemplateParameters = {
        ...originalTemplateParameters,
        // The static loader skeleton, kept in sync with the loader page by privateAppBootScreen.test.tsx
        privateBootScreen: readFileSync(
            path.resolve(__dirname, 'src/app/private-app/privateAppBootScreen.snap'),
            'utf8'
        ),
    };
    const publicTemplateParameters = {
        ...originalTemplateParameters,
        // The static loader, kept in sync with the loader page by publicAppBootScreen.test.tsx
        publicBootScreen: readFileSync(path.resolve(__dirname, 'src/app/public-app/publicAppBootScreen.snap'), 'utf8'),
    };
    // Set the theme of private.ejs's and public.ejs's static loaders before the first paint: their own runtime, so
    // they don't wait for the deferred runtime.js, and a blocking script in <head> (BootInHeadPlugin)
    const privateBoot = { import: path.resolve('./src/app/private-app/privateBoot.ts'), runtime: false as const };
    const privateChunks = [...getIndexChunks('private-index'), 'private-boot'];
    const publicBoot = { import: path.resolve('./src/app/public-app/publicBoot.ts'), runtime: false as const };
    plugins.push({
        apply: (compiler) => {
            compiler.hooks.compilation.tap('BootInHeadPlugin', (compilation) => {
                HtmlWebpackPlugin.getHooks(compilation).alterAssetTagGroups.tap('BootInHeadPlugin', (data) => {
                    const isBoot = (tag: HtmlTagObject) =>
                        tag.tagName === 'script' && /\/(private|public)-boot\.[^/]*js$/.test(`${tag.attributes.src}`);
                    const tags = data.bodyTags.filter(isBoot);
                    tags.forEach((tag) => {
                        tag.attributes.defer = false;
                    });
                    // Before the stylesheets, which a script would otherwise wait for
                    data.headTags = [...tags, ...data.headTags];
                    data.bodyTags = data.bodyTags.filter((tag) => !isBoot(tag));
                    return data;
                });
            });
        },
    });

    const { pre, unsupported } = config.entry as any;

    if (webpackOptions.appMode === 'standalone') {
        config.entry = {
            pre,
            ['private-index']: [path.resolve('./src/app/private-app/index.tsx'), getSupportedEntry()],
            ['private-boot']: privateBoot,
            unsupported,
        };

        plugins.splice(
            htmlIndex,
            1,
            new HtmlWebpackPlugin({
                filename: 'index.html',
                template: path.resolve('./src/private.ejs'),
                templateParameters: privateTemplateParameters,
                scriptLoading: 'defer' as const,
                chunks: privateChunks,
                inject: 'body' as const,
            })
        );

        addDevEntry(config);

        return config;
    }

    config.entry = {
        pre,
        ['private-index']: [path.resolve('./src/app/private-app/index.tsx'), getSupportedEntry()],
        ['private-boot']: privateBoot,
        ['public-index']: [path.resolve('./src/app/public-app/index.tsx'), getSupportedEntry()],
        ['public-boot']: publicBoot,
        ['lite-index']: [path.resolve('./src/app/lite-app/index.tsx'), getSupportedEntry()],
        storage: path.resolve('./src/app/hostStorage.ts'),
        unsupported,
    };

    const rewrites: any[] = [];
    // @ts-ignore
    config.devServer.historyApiFallback.rewrites = rewrites;

    // Replace the old html webpack plugin with this
    plugins.splice(
        htmlIndex,
        1,
        new HtmlWebpackPlugin({
            filename: 'private.html',
            template: path.resolve('./src/private.ejs'),
            templateParameters: privateTemplateParameters,
            scriptLoading: 'defer' as const,
            chunks: privateChunks,
            inject: 'body' as const,
        })
    );
    rewrites.push({ from: /^\/u\//, to: '/private.html' });

    plugins.splice(
        htmlIndex,
        0,
        new HtmlWebpackPlugin({
            filename: 'index.html',
            template: path.resolve('./src/public.ejs'),
            templateParameters: publicTemplateParameters,
            scriptLoading: 'defer',
            chunks: [...getIndexChunks('public-index'), 'public-boot'],
            inject: 'body',
        })
    );

    plugins.splice(
        htmlIndex,
        0,
        new HtmlWebpackPlugin({
            filename: 'storage.html',
            template: path.resolve('./src/storage.ejs'),
            templateParameters: originalTemplateParameters,
            scriptLoading: 'defer',
            chunks: ['storage'],
            inject: 'body',
        })
    );

    rewrites.push({ from: /^\/lite/, to: '/lite/index.html' });
    plugins.splice(
        htmlIndex,
        0,
        new HtmlWebpackPlugin({
            filename: 'lite/index.html',
            template: path.resolve('./src/lite.ejs'),
            templateParameters: originalTemplateParameters,
            scriptLoading: 'defer',
            chunks: getIndexChunks('lite-index'),
            inject: 'body',
        })
    );

    const { pages, hreflangs } = await pagePromise;

    pages.forEach(({ rewrite }) => {
        rewrites.push(rewrite);
    });

    plugins.push(
        new CopyIndexHtmlWebpackPlugin((source) => {
            const compiled = template(
                source,
                // Note: We use two different template interpolations, due to <%= require('./favicon.svg' %>, which requires
                // a lot more effort to support properly, so we use the default loader for that and our own loader for this.
                {
                    evaluate: /\{\{([\s\S]+?)\}\}/g,
                    interpolate: /\{\{=([\s\S]+?)\}\}/g,
                    escape: /\{\{-([\s\S]+?)\}\}/g,
                }
            );

            const index = {
                name: 'index.html',
                data: compiled(
                    getTemplateParameters(originalTemplateParameters, hreflangs, '', {
                        title: originalTemplateParameters.appName,
                        description: originalTemplateParameters.description,
                        pathname: '/',
                    })
                ),
            };

            const rest = pages.map(({ shortLocalizedPathname, filename, parameters }) => {
                return {
                    name: filename,
                    data: compiled(
                        getTemplateParameters(originalTemplateParameters, hreflangs, shortLocalizedPathname, parameters)
                    ),
                };
            });
            return [index, ...rest];
        })
    );

    return config;
};

export default result;
