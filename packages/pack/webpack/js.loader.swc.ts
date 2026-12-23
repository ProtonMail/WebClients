import type { EnvConfig } from '@swc/core';
import path from 'path';

import type { JsLoaderOptions } from '../lib/interface';
import { TRANSPILE_EXCLUDE_FILES, TRANSPILE_NODE_MODULES } from './constants';
import { excludeNodeModulesExcept, excludeFiles, createRegex } from './helpers/regex';

/** SWC injects core-js imports into the files it transpiles, which may belong to packages that don't
 * declare core-js. Resolve them to the copy whose version `env.coreJs` targets. */
const coreJsResolve = { alias: { 'core-js': path.dirname(require.resolve('core-js/package.json')) } };

const getUnsupportedLoader = () => {
    return {
        loader: require.resolve('swc-loader'),
        options: {
            env: { coreJs: require('core-js/package.json').version, mode: 'entry', targets: 'ie 11' },
        },
    };
};

const getSwcLoader = ({ browserslist, isProduction = false, hasReactRefresh = true }: JsLoaderOptions) => {
    const env: EnvConfig = {
        coreJs: require('core-js/package.json').version,
        mode: 'entry',
        targets: browserslist,
        shippedProposals: true /* needed for typed-array base64 and hex functions */,
    };
    return {
        loader: require.resolve('swc-loader'),
        options: {
            env,
            jsc: {
                parser: {
                    syntax: 'typescript',
                    tsx: true,
                    dynamicImport: true,
                },
                transform: {
                    react: {
                        runtime: 'automatic',
                        refresh: !isProduction && hasReactRefresh,
                    },
                },
            },
        },
    };
};

export const getJsLoader = (options: JsLoaderOptions) => {
    return {
        test: /\.m?js$|\.tsx?$/,
        exclude: createRegex(
            excludeNodeModulesExcept(TRANSPILE_NODE_MODULES),
            excludeFiles([...TRANSPILE_EXCLUDE_FILES, 'pre.ts', 'unsupported.ts'])
        ),
        use: getSwcLoader(options),
        resolve: coreJsResolve,
    };
};

export const getJsLoaders = (options: JsLoaderOptions) => {
    return [
        {
            test: /(unsupported|pre)\.ts$/,
            use: getUnsupportedLoader(),
            resolve: coreJsResolve,
        },
        getJsLoader(options),
    ];
};
