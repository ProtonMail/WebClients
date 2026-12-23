import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import TerserPlugin from 'terser-webpack-plugin';
import { register } from 'tsx/cjs/api';

const require = createRequire(import.meta.url);

const MiniCssExtractPlugin = require('mini-css-extract-plugin');
// tsx's scoped require adds ?namespace= to resolved loader paths, which webpack passes to the loaders as options.
const unregister = register();
const { getJsLoader } = require('@proton/pack/webpack/js.loader.swc.ts');
const getCssLoaders = require('@proton/pack/webpack/css.loader.ts').default;
const getAssetsLoaders = require('@proton/pack/webpack/assets.loader.ts').default;
unregister();

function getAbsolutePath(value) {
    return dirname(require.resolve(join(value, 'package.json')));
}

function getOwnCopy(name) {
    return realpathSync(join(import.meta.dirname, '../node_modules', name));
}

/** @type { import('@storybook/react-webpack5').StorybookConfig } */
export default {
    addons: [getAbsolutePath('@storybook/addon-docs'), getAbsolutePath('@storybook/addon-a11y')],
    core: {
        disableTelemetry: true,
    },
    framework: {
        name: getAbsolutePath('@storybook/react-webpack5'),
        options: {},
    },
    staticDirs: ['../src/assets', '../src/assets/favicons'],
    // Storybook v10: use *.stories.(js|ts|tsx) for CSF and *.mdx for standalone docs
    stories: ['../src/stories/**/*.stories.@(ts|tsx)', '../src/stories/**/*.mdx'],
    typescript: {
        reactDocgen: 'react-docgen-typescript',
        reactDocgenTypescriptOptions: {
            shouldRemoveUndefinedFromOptional: true,
            propFilter: (property) => {
                if (property.parent) {
                    /**
                     * Only generate docs for properties which are not a part of the @types
                     * package. That way we don't get all the inherited dom attributes for
                     * example from "React.FC<React.HTMLAttributes<HTMLDivElement>>".
                     *
                     * Usually examples covered in Storybook docs as well as react-docgen-typescript
                     * itself show a different code-snippet to deal with this, one which ignores
                     * solely based on "node_modules".
                     *
                     * Since we're defining the components used in our storybook outside this codebase
                     * and importing it through node_modules, that won't do for us, we need to be
                     * more specific.
                     */
                    return !property.parent.fileName.includes('/node_modules/@types/');
                }

                return true;
            },
        },
    },
    webpackFinal: async (config, { configType }) => {
        const isProduction = configType === 'PRODUCTION';

        const options = {
            isProduction,
            hasReactRefresh: false,
        };

        return {
            ...config,
            experiments: { ...config.experiments, asyncWebAssembly: true },
            module: {
                ...config.module,
                rules: [
                    // Filter out JS/CSS loaders that are not related to MDX to prevent Webpack from blowing up due to conflicting rules
                    ...config.module.rules.filter((rule) => {
                        return rule && rule.test && rule.test.toString().includes('mdx');
                    }),
                    ...[getJsLoader(options), ...getCssLoaders(options), ...getAssetsLoaders()],
                ],
            },
            node: {
                ...config.node,
                __dirname: true,
                __filename: true,
            },
            optimization: {
                ...config.optimization,
                minimizer: [
                    // Replace Storybook's default minimizer and disable parallel so that the CI doesn't OOM
                    new TerserPlugin({
                        parallel: 1,
                    }),
                ],
            },
            plugins: [
                ...config.plugins,
                new MiniCssExtractPlugin({
                    filename: isProduction ? '[name].[contenthash:8].css' : '[name].css',
                    chunkFilename: isProduction ? '[id].[contenthash:8].css' : '[id].css',
                }),
            ],
            resolve: {
                ...config.resolve,
                // Storybook is on the `react19` catalog: shared packages would otherwise load the React 18 installed
                // next to them, and their own copies of React Router with their own router context
                alias: {
                    ...config.resolve.alias,
                    react: getOwnCopy('react'),
                    'react-dom': getOwnCopy('react-dom'),
                    'react-router-dom': getOwnCopy('react-router-dom'),
                    // The one react-router-dom uses, which shared packages also import directly
                    'react-router': dirname(
                        require.resolve('react-router/package.json', { paths: [getOwnCopy('react-router-dom')] })
                    ),
                },
                fallback: {
                    ...config.resolve.fallback,
                    // For some reason storybook brings in openpgp as a dependency and we need to
                    // explicitly disable these in the webpack config
                    crypto: false,
                    iconv: false,
                    stream: false,
                    // Drive's thumbnails use mime-types, which needs path, as in the Drive app
                    path: require.resolve('path-browserify'),
                },
            },
        };
    },
};
