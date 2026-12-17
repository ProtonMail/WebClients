import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { build } from 'esbuild';
import { rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, isAbsolute, relative, resolve } from 'node:path';
import type { Video } from 'playwright';
import { type Plugin, normalizePath } from 'vite';
import { mergeConfig } from 'vitest/config';
import type { BrowserCommand } from 'vitest/node';
import type { Reporter } from 'vitest/reporters';

import { sharedVitestConfig } from '@proton/vitest-config/shared';

// Themes are imported as strings, as the RAW_TEXT rule in packages/pack/webpack/css.loader.js does.
const rawThemes = (): Plugin => ({
    name: 'proton-raw-themes',
    enforce: 'pre',
    async resolveId(source, importer) {
        if (!/\.theme\.css$|\.raw\.scss$/.test(source)) {
            return null;
        }
        const resolved = await this.resolve(source, importer, { skipSelf: true });
        return resolved ? `${resolved.id}?raw` : null;
    },
});

// `@proton/raw-images` runs its WASM decoders in a classic worker that loads them with `importScripts` from its own
// folder. webpack bundles that worker and copies `dist/` next to it; here the worker is served as one bundled script,
// with `dist/` next to it.
// With forward slashes, as Vite's URLs (Windows paths have backslashes).
const rawImagesRoot = normalizePath(resolve(import.meta.dirname, '../raw-images'));

const rawImagesWorkers = (): Plugin => ({
    name: 'proton-raw-images-workers',
    configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
            const match = req.url?.match(
                /^(?:\/@fs)?(.*\/packages\/raw-images)\/src\/(worker-\w+\.ts|(?:dcraw|cr3)\.(?:js|wasm))$/
            );
            // Only the real package folder, whatever the URL says.
            if (!match || match[1] !== rawImagesRoot) {
                return next();
            }
            const [, , file] = match;
            const [name, extension] = file.split('.');
            try {
                if (extension === 'ts') {
                    const { outputFiles } = await build({
                        entryPoints: [`${rawImagesRoot}/src/${name}.ts`],
                        bundle: true,
                        format: 'iife',
                        write: false,
                    });
                    res.setHeader('Content-Type', 'text/javascript');
                    return res.end(outputFiles[0].text);
                }
                const content = await readFile(`${rawImagesRoot}/dist/${name}.${extension}`);
                res.setHeader('Content-Type', extension === 'wasm' ? 'application/wasm' : 'text/javascript');
                res.end(content);
            } catch (error) {
                next(error);
            }
        });
    },
});

// Opt-in media for merge requests (`test:media`, see the drive-tests skill). Unset, the tests run as on CI.
// - DRIVE_BROWSER_MEDIA_DIR: output folder, a sub-folder of this package (Vite refuses to write outside it). Set, the
//   run is limited to one test file (see `singleFileReporter`), recorded as `<test file>.webm`, and `saveScreenshot`
//   writes `<name>.webp` there.
// - DRIVE_BROWSER_TRACE: a Vitest trace mode (`on`, `retain-on-failure`…), for Playwright traces.
const mediaDir = process.env.DRIVE_BROWSER_MEDIA_DIR
    ? resolve(import.meta.dirname, process.env.DRIVE_BROWSER_MEDIA_DIR)
    : undefined;
const mediaDirFromPackage = mediaDir && relative(import.meta.dirname, mediaDir);
if (
    mediaDirFromPackage !== undefined &&
    (!mediaDirFromPackage || mediaDirFromPackage.startsWith('..') || isAbsolute(mediaDirFromPackage))
) {
    throw new Error(`DRIVE_BROWSER_MEDIA_DIR must be a sub-folder of ${import.meta.dirname}, such as __media__`);
}
// Playwright names its videos `page@<hash>.webm`: they go here, and `saveVideo` copies each one to its test file's
// name. Emptied on each run, so no video of an earlier run is left to pick by mistake.
const rawVideosDir = mediaDir && `${mediaDir}/.raw-videos`;
if (rawVideosDir) {
    rmSync(rawVideosDir, { recursive: true, force: true });
}

// Playwright opens one page per worker and records it as a whole, so with several test files in one page the video
// would show all of them under each file's name: media is for one test file at a time.
const singleFileReporter: Reporter = {
    onTestRunStart(specifications) {
        if (mediaDir && specifications.length !== 1) {
            console.error(
                `Media needs exactly one test file, got ${specifications.length}: pass one, \`test:media <test file>\`.`
            );
            process.exit(1);
        }
    },
};

// The page of each video already saved, to catch two test files sharing a page whatever the way they got there.
const savedVideos = new Map<Video, string>();

// Called by the setup after each test file, with media on. Playwright writes the video when the page closes, after
// the file's tests: not awaited, so the test doesn't wait for its own page to close.
const saveVideo: BrowserCommand<[]> = ({ testPath, page }) => {
    const video = page.video();
    if (!mediaDir || !testPath || !video) {
        return;
    }
    const claimedBy = savedVideos.get(video);
    if (claimedBy && claimedBy !== testPath) {
        throw new Error(`${testPath} shares its page, and so its video, with ${claimedBy}: run one test file.`);
    }
    savedVideos.set(video, testPath);
    const target = `${mediaDir}/${basename(testPath).replace(/\.browser\.test\.tsx?$/, '')}.webm`;
    // A video of an earlier run must not stay if this one fails to save.
    rmSync(target, { force: true });
    video.saveAs(target).catch((error: unknown) => {
        console.error(`Could not save the video of ${testPath} to ${target}:`, error);
    });
};

const traceModes = ['on', 'off', 'on-first-retry', 'on-all-retries', 'retain-on-failure'] as const;
const traceMode = traceModes.find((mode) => mode === process.env.DRIVE_BROWSER_TRACE);
if (process.env.DRIVE_BROWSER_TRACE && !traceMode) {
    throw new Error(`DRIVE_BROWSER_TRACE must be one of ${traceModes.join(', ')}`);
}

/**
 * Browser tests (`*.browser.test.tsx`) run in headless Chromium. The unit tests (vitest.config.ts) exclude them.
 * Only the tests go through Vite: the app build stays on webpack.
 */
const config = mergeConfig(sharedVitestConfig, {
    plugins: [react(), rawThemes(), rawImagesWorkers()],
    define: {
        'process.env': JSON.stringify({}),
    },
    // `importOriginal` in the zustand mock (vitest.browser.setup.ts) needs zustand not prebundled.
    optimizeDeps: {
        include: [
            'zustand > use-sync-external-store/shim/with-selector.js',
            // Imported dynamically by the thumbnail generator: listed so Vite doesn't reload the page mid-run.
            'heic-to/csp',
            'mime-types',
        ],
        exclude: ['zustand'],
    },
    resolve: {
        alias: [
            // Generated by SandboxedLibrariesPlugin in the webpack build.
            {
                find: 'proton-sandboxed-libraries',
                replacement: `${import.meta.dirname}/modules/sandbox/__mocks__/sandboxedLibraries.ts`,
            },
            // webpack-style `~package` imports in our SCSS.
            { find: /^~(.+)$/, replacement: '$1' },
        ],
    },
    test: {
        browser: {
            enabled: true,
            provider: playwright(
                mediaDir
                    ? {
                          contextOptions: {
                              recordVideo: { dir: rawVideosDir, size: { width: 1280, height: 720 } },
                          },
                      }
                    : {}
            ),
            headless: true,
            // Same viewport as the e2e tests.
            viewport: { width: 1280, height: 720 },
            // Match text like Playwright (substring, case insensitive), so the page objects find the same elements.
            locators: { exact: false },
            screenshotFailures: false,
            ...(traceMode && {
                trace: { mode: traceMode, ...(mediaDir && { tracesDir: `${mediaDir}/traces` }) },
            }),
            commands: { saveVideo },
            instances: [{ browser: 'chromium' }],
        },
        globals: false,
        include: ['**/*.browser.test.{ts,tsx}'],
        exclude: ['**/node_modules/**'],
        ...(mediaDir && { provide: { driveBrowserMediaDir: mediaDir } }),
        setupFiles: [`${import.meta.dirname}/vitest.browser.setup.ts`],
    },
});

// Coverage stays with the unit tests.
config.test = { ...config.test, coverage: { enabled: false } };
// Added after the merge: mergeConfig concatenates arrays, so `reporters` in the config above would add a second
// default reporter to the shared one.
if (mediaDir) {
    config.test.reporters = [...(config.test.reporters ?? []), singleFileReporter];
}

export default config;
