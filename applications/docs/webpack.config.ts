import type { Configuration, RuleSetRule } from 'webpack'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import HtmlWebpackPlugin from 'html-webpack-plugin'

import { getIndexChunks } from '@proton/pack/webpack/entries'

import { type WebpackEnvArguments, getWebpackOptions } from '@proton/pack/lib/config'
import { addDevEntry, getConfig } from '@proton/pack/webpack.config'

import appConfig from './appConfig'

const result = (opts: WebpackEnvArguments): Configuration => {
  const webpackOptions = getWebpackOptions(opts, { appConfig })
  // The dev server's type checker takes about 1-2 GB per app. Environments that type check on their own, like
  // agent sandboxes running several dev servers, turn it off with DOCS_DEV_SKIP_TYPECHECK=true.
  if (process.env.DOCS_DEV_SKIP_TYPECHECK === 'true') {
    webpackOptions.errorLogs = false
    webpackOptions.warningLogs = false
  }
  const config = getConfig(webpackOptions)

  if (webpackOptions.appMode === 'standalone') {
    addDevEntry(config)
  }

  config.plugins = config.plugins || []

  const htmlPlugin = config.plugins.find((plugin): plugin is HtmlWebpackPlugin => {
    return plugin instanceof HtmlWebpackPlugin
  })
  if (!htmlPlugin) {
    throw new Error('Missing html plugin')
  }

  const htmlIndex = config.plugins.indexOf(htmlPlugin)

  const templateParameters = {
    ...htmlPlugin.userOptions.templateParameters,
    defineWebpackConfig: JSON.stringify(webpackOptions.defineWebpackConfig),
    // The boot curtain's script is a plain public asset, whose URL changes with its content, as cached assets' do
    doc2BootVersion: createHash('sha256')
      .update(readFileSync(path.resolve(__dirname, 'public/assets/doc2-boot.js')))
      .digest('hex')
      .slice(0, 12),
  }

  config.plugins.splice(
    htmlIndex,
    1,
    new HtmlWebpackPlugin({
      chunks: getIndexChunks('index', true),
      filename: 'index.html',
      inject: true,
      scriptLoading: 'defer',
      template: path.resolve('./src/app.ejs'),
      templateParameters,
    }),
  )

  config.resolve = {
    ...config.resolve,
    alias: {
      ...config.resolve?.alias,
      // Support import aliases.
      '~/components': path.resolve(__dirname, 'src/app/components'),
      '~/drive-sdk': path.resolve(__dirname, 'src/app/drive-sdk'),
      '~/utils': path.resolve(__dirname, 'src/app/utils'),
      '~/redux-store': path.resolve(__dirname, 'src/app/redux-store'),
      '~/homepage': path.resolve(__dirname, 'src/app/homepage'),
      '~/config': path.resolve(__dirname, 'src/app/config'),
    },
    extensions: ['.ts', '.tsx', '.js', '.jsx', '.json'],
  }

  // The @proton-docs packages (@proton-docs/homepage, @proton-docs/realtime-sdk) ship built code with shortened names,
  // and a source map next to it. Read it, so the app's source maps, and the stack traces Sentry shows, lead back to the
  // packages' own sources instead of their dist files.
  config.module?.rules?.push({
    test: /\.js$/,
    include: /[\\/]node_modules[\\/]@proton-docs[\\/]/,
    extractSourceMap: true,
  })

  // @ts-expect-error
  const scssRule = config.module.rules.find((rule) => rule.test.toString().includes('scss'))
  // @ts-expect-error
  const postCssLoader = scssRule.use.find((use) => use.loader.includes('postcss-loader')) as unknown
  // @ts-expect-error
  postCssLoader.options.postcssOptions.plugins.push(require('tailwindcss')())

  // @ts-expect-error
  const jsLoader = config.module.rules.find((rule) => rule.test.toString().includes('tsx?'))
  // @ts-expect-error
  jsLoader.use.options.plugins.push(require('@babel/plugin-transform-private-methods').default)

  // In dev, React Refresh's Babel plugin makes every component that calls hooks call `$RefreshSig$`, which only the
  // app's compilation defines: ReactRefreshWebpackPlugin leaves out child compilations. app.ejs requires
  // bootScreens.tsx, which html-webpack-plugin builds and runs in its own child compilation, `HtmlWebpackCompiler`, so
  // that compilation builds it and its imports without the plugin, and the app keeps hot reload.
  const reactRefreshBabel = require.resolve('react-refresh/babel', {
    paths: [path.dirname(require.resolve('@proton/pack/package.json'))],
  })
  const { use: jsUse, ...jsCondition } = jsLoader as Omit<RuleSetRule, 'use'> & {
    use: { loader: string; options: { plugins: unknown[] } }
  }
  if (jsUse.options.plugins.includes(reactRefreshBabel)) {
    const rules = config.module!.rules!
    rules.splice(rules.indexOf(jsLoader), 1, {
      ...jsCondition,
      oneOf: [
        {
          compiler: 'HtmlWebpackCompiler',
          use: {
            ...jsUse,
            options: {
              ...jsUse.options,
              plugins: jsUse.options.plugins.filter((plugin) => plugin !== reactRefreshBabel),
            },
          },
        },
        { use: jsUse },
      ],
    })
  }

  return config
}

export default result
