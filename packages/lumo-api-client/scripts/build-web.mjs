/**
 * Builds the `web` entry as a standalone npm package in `dist-web/`: bundled ESM (crypto included,
 * OpenPGP in a lazy chunk) and type declarations, with no dependencies.
 *
 * It is published as `@protontech/lumo-api-client`: on npmjs, `@proton` is another organization's
 * scope, and `@protontech` is Proton's.
 *
 * Usage: `pnpm --filter @proton/lumo-api-client build:web [--pack]`
 *
 * `publish:web` (`--publish`) then publishes it to `$PUBLISH_REGISTRY`, unless the registry already has
 * this version, like the filtered `pnpm publish` of the other packages does in the `build:publish` CI job.
 * Bump `version` in package.json to publish a new one.
 */
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFileSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outdir = join(root, 'dist-web');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const PUBLISH_SCOPE = '@protontech';
const PUBLISHED_NAME = `${PUBLISH_SCOPE}/lumo-api-client`;

/**
 * `core/client` imports `core/desktop-tools`, which holds a React hook for the Lumo desktop app.
 * The web client never calls it, so React is stubbed rather than made a dependency of every site.
 */
const stubReact = {
    name: 'stub-react',
    setup(build) {
        build.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'stub-react' }));
        build.onLoad({ filter: /.*/, namespace: 'stub-react' }, () => ({
            contents: `const unavailable = () => { throw new Error('React hooks are not available in ${PUBLISHED_NAME}'); };
export const useEffect = unavailable;
export const useState = unavailable;`,
            loader: 'js',
        }));
    },
};

rmSync(outdir, { recursive: true, force: true });

await build({
    entryPoints: { index: join(root, 'web.ts') },
    outdir,
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    sourcemap: true,
    legalComments: 'linked',
    plugins: [stubReact],
    logLevel: 'info',
});

execFileSync(
    'tsc',
    [
        '--declaration',
        '--emitDeclarationOnly',
        '--skipLibCheck',
        '--noEmit',
        'false',
        '--project',
        join(root, 'tsconfig.web.json'),
    ],
    { cwd: root, stdio: 'inherit' }
);

// Only the entry's own types are public; the rest would point at `@proton/*` workspace types.
const publicTypes = new Set(['web.d.ts', join('web', 'types.d.ts')]);
for (const file of readdirSync(outdir, { recursive: true })) {
    if ((file.endsWith('.d.ts') && !publicTypes.has(file)) || file.endsWith('.tsbuildinfo')) {
        rmSync(join(outdir, file));
    }
}
for (const dir of readdirSync(outdir, { withFileTypes: true })) {
    if (
        dir.isDirectory() &&
        readdirSync(join(outdir, dir.name), { recursive: true }).every((f) => !f.endsWith('.ts'))
    ) {
        rmSync(join(outdir, dir.name), { recursive: true });
    }
}

writeFileSync(
    join(outdir, 'package.json'),
    JSON.stringify(
        {
            name: PUBLISHED_NAME,
            version: pkg.version,
            description: 'Lumo client for websites: streams answers and sources from the Lumo API.',
            keywords: ['lumo', 'proton', 'ai', 'assistant'],
            license: pkg.license,
            author: pkg.author,
            homepage: 'https://github.com/ProtonMail/WebClients/tree/main/packages/lumo-api-client#readme',
            repository: {
                type: 'git',
                url: 'git+https://github.com/ProtonMail/WebClients.git',
                directory: 'packages/lumo-api-client',
            },
            type: 'module',
            sideEffects: false,
            exports: { '.': { types: './web.d.ts', import: './index.js' } },
            publishConfig: { access: 'public' },
        },
        null,
        4
    )
);

copyFileSync(join(root, 'web', 'README.md'), join(outdir, 'README.md'));
copyFileSync(join(root, '..', '..', 'LICENSE'), join(outdir, 'LICENSE'));

if (process.argv.includes('--pack')) {
    execFileSync('npm', ['pack', '--pack-destination', root], { cwd: outdir, stdio: 'inherit' });
}

if (process.argv.includes('--publish')) {
    const registry = process.env.PUBLISH_REGISTRY;
    if (!registry) {
        throw new Error('PUBLISH_REGISTRY is not set');
    }
    // The scoped registry wins over --registry when an .npmrc sets one, so it is overridden too.
    const registryArgs = ['--registry', registry, `--${PUBLISH_SCOPE}:registry=${registry}`];
    const spec = `${PUBLISHED_NAME}@${pkg.version}`;

    let published = '';
    try {
        published = execFileSync('npm', ['view', spec, 'version', ...registryArgs], {
            cwd: outdir,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
        }).trim();
    } catch {
        // E404: the package has never been published.
    }

    if (published === pkg.version) {
        console.log(`${spec} is already published, skipping.`);
    } else {
        execFileSync('npm', ['publish', ...registryArgs], { cwd: outdir, stdio: 'inherit' });
    }
}
