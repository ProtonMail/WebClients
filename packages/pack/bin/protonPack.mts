#!/usr/bin/env node
import { Command, InvalidArgumentError, Option } from 'commander';
import { execa, type Options } from 'execa';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { styleText } from 'node:util';
import portfinder from 'portfinder';

import type { ProtonPackOptions } from '../lib/interface';

const require = createRequire(import.meta.url);
const webpackCli = require.resolve('webpack-cli/bin/cli.js');

const parseApi = (api: string) => {
    if (!api.startsWith('http') && !api.startsWith('/api')) {
        throw new InvalidArgumentError('Must start with http or /api.');
    }
    return api;
};

const parsePublicPath = (publicPath: string) => {
    if (!publicPath.startsWith('/') || !publicPath.endsWith('/')) {
        throw new InvalidArgumentError('Must start and end with a forward slash.');
    }
    return publicPath;
};

const parsePort = (port: string) => {
    const portNumber = Number(port);
    if (!Number.isInteger(portNumber) || portNumber <= 0) {
        throw new InvalidArgumentError('Must be a positive integer.');
    }
    return portNumber;
};

const sharedOptions = () => [
    new Option('--app-mode <mode>', 'standalone signs in inside the app, sso gets its session from account').choices([
        'standalone',
        'sso',
    ]),
    new Option(
        '--version-scheme <scheme>',
        'version format used when there is no git tag: legacy 5.0.999.999 or semver 5.999.999'
    ).choices(['legacy', 'semver']),
    new Option('--api <url>', 'backend to use: an http(s) URL, or a path starting with /api').argParser(parseApi),
    new Option('--no-api-proxy', 'call the --api URL directly instead of proxying it through /api'),
    new Option('--sso <url>', 'URL of the account app, compiled in as SSO_URL'),
    new Option('--public-path <path>', 'path the app is served from').argParser(parsePublicPath),
    new Option('--feature-flags <flags>', 'compiled in as WEBPACK_FEATURE_FLAGS'),
    new Option('--babel-loader', 'transpile JavaScript with Babel instead of SWC'),
    new Option(
        '--handle-support-and-errors',
        'leave out the pre and unsupported entry chunks: the app handles unsupported browsers and script errors itself'
    ),
    new Option(
        '--convert-logical-css',
        'convert logical CSS properties (margin-inline-start) to left/right ones at build time, instead of shipping .ltr.css fallback stylesheets'
    ),
    new Option(
        '--prepend-async-css',
        'prepend css chunks that are loaded asynchronously so that the initial css file gets priority'
    ),
    new Option('--analyze', 'add the webpack-bundle-analyzer report'),
    new Option('--benchmark-build', 'record build memory and CPU use'),
];

const buildOptions = () => [new Option('--no-sri', 'skip subresource integrity hashes')];

const devServerOptions = () => [
    new Option('--port <port>', 'first port to try; the next free one is used if it is taken')
        .argParser(parsePort)
        .default(8080),
    new Option('--warning-logs', 'report TypeScript warnings'),
    new Option('--no-error-logs', 'do not report TypeScript errors'),
    new Option('--overlay-warnings', 'show a full screen overlay when there are compiler warnings'),
    new Option('--overlay-errors', 'show a full screen overlay when there are compiler errors'),
    new Option('--overlay-runtime-errors', 'show a full screen overlay when there are runtime errors'),
];

const LEGACY_FLAGS_DEADLINE = '2027-01-15';

const legacyFlags = {
    '--appMode': '--app-mode',
    '--featureFlags': '--feature-flags',
    '--publicPath': '--public-path',
    '--babelLoader': '--babel-loader',
    '--handleSupportAndErrors': '--handle-support-and-errors',
    '--noLogicalScss': '--convert-logical-css',
    '--prependAsyncCss': '--prepend-async-css',
    '--benchmarkBuild': '--benchmark-build',
    '--optimizeAssets': undefined,
};

const warnLegacyFlag = (legacyFlag: string, replacement: string | undefined) => {
    const advice = replacement ? `use ${replacement}` : 'it does nothing, remove it';
    // eslint-disable-next-line no-console
    console.warn(
        styleText(
            'yellow',
            `${legacyFlag} is deprecated and will be removed after ${LEGACY_FLAGS_DEADLINE}: ${advice}.`
        )
    );
};

const getLegacyAlias = (legacyFlag: string, replacement: Option | undefined) => {
    if (!replacement) {
        return new Option(legacyFlag).hideHelp();
    }
    const alias = new Option(replacement.required ? `${legacyFlag} <value>` : legacyFlag).hideHelp();
    if (!replacement.required && alias.attributeName() !== replacement.attributeName()) {
        alias.implies({ [replacement.attributeName()]: true });
    }
    if (replacement.argChoices) {
        alias.choices(replacement.argChoices);
    }
    if (replacement.parseArg) {
        alias.argParser(replacement.parseArg);
    }
    return alias;
};

const addLegacyAliases = (command: Command) => {
    Object.entries(legacyFlags).forEach(([legacyFlag, replacementFlag]) => {
        const replacement = command.options.find((option) => option.long === replacementFlag);
        if (replacementFlag && !replacement) {
            return;
        }
        const alias = getLegacyAlias(legacyFlag, replacement);
        command.addOption(alias);
        command.on(`option:${alias.name()}`, () => warnLegacyFlag(legacyFlag, replacementFlag));
    });
};

const addOptions = (command: Command, options: Option[]) => {
    options.forEach((option) => command.addOption(option));
    addLegacyAliases(command);
    return command;
};

const getWebpackArgs = (options: Partial<ProtonPackOptions>, extraWebpackArgs: string[]) => [
    '--env',
    `protonPackOptions=${JSON.stringify(options)}`,
    ...extraWebpackArgs,
];

const run = (file: string, args: string[], options: Options) => {
    // eslint-disable-next-line no-console
    console.log(styleText('cyan', [file, ...args].join(' ')), '\n');
    return execa(file, args, options);
};

const program = new Command('proton-pack').description('build and serve Proton web apps with webpack');

addOptions(program.command('build').description('create an optimized production build'), [
    ...sharedOptions(),
    ...buildOptions(),
])
    .argument('[webpackArgs...]', 'passed on to webpack')
    .action(async (extraWebpackArgs: string[], options: Partial<ProtonPackOptions>) => {
        // eslint-disable-next-line no-console
        console.log(styleText('magenta', 'Creating a production build...\n'));

        const outputPath = path.resolve('./dist');
        await fs.rm(outputPath, { recursive: true, force: true });
        await run(
            webpackCli,
            ['--progress', `--output-path=${outputPath}`, ...getWebpackArgs(options, extraWebpackArgs)],
            { stdio: 'inherit' }
        );
        await run(path.resolve(import.meta.dirname, '../scripts/validate.sh'), [outputPath], { stdio: 'inherit' });
        const dotFiles = await Promise.all(
            ['.htaccess', '.well-known'].map(async (file) => {
                try {
                    await fs.access(`${outputPath}/${file}`);
                    return file;
                } catch {}
            })
        );
        await run(`tar -czvf ../webapp-bundle.tar.gz * ${dotFiles.filter(Boolean).join(' ')} 2> /dev/null`, [], {
            stdio: 'inherit',
            cwd: outputPath,
            shell: true,
        });
    });

addOptions(program.command('dev-server').description('run locally'), [...sharedOptions(), ...devServerOptions()])
    .argument('[webpackArgs...]', 'passed on to webpack')
    .action(async (extraWebpackArgs: string[], options: Partial<ProtonPackOptions> & { port: number }) => {
        // eslint-disable-next-line no-console
        console.log(styleText('magenta', 'Starting development server...\n'));

        portfinder.basePort = options.port;
        const port = await portfinder.getPortPromise();

        await run(webpackCli, ['serve', '--progress', `--port=${port}`, ...getWebpackArgs(options, extraWebpackArgs)], {
            stdio: 'inherit',
        });
    });

program.parseAsync();
