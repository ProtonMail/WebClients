import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { type Plugin, mergeConfig } from 'vitest/config';

import driveBrowserConfig from '@proton/drive/vitest.browser.config';
import { getReactTestResolve } from '@proton/vitest-config/react';

// react-router-dom-v5-compat is React Router 6 behind v5's API: it imports its own react-router, 6, which the dedupe
// below (5) would replace. Same rule as webpack.config.ts.
// With forward slashes, as Vite's ids (Windows paths have backslashes).
const toVitePath = (path: string) => path.replaceAll('\\', '/');
const v5CompatPath = realpathSync(join(import.meta.dirname, 'node_modules', 'react-router-dom-v5-compat'));
const routerPackage = createRequire(v5CompatPath).resolve('react-router/package.json', { paths: [v5CompatPath] });
const v5CompatDir = toVitePath(v5CompatPath);
const router6 = toVitePath(join(dirname(routerPackage), 'dist/index.js'));
const v5CompatRouter = (): Plugin => ({
    name: 'drive-v5-compat-router',
    enforce: 'pre',
    resolveId(source, importer) {
        return source === 'react-router' && importer?.startsWith(v5CompatDir) ? router6 : null;
    },
});

/**
 * Browser tests (`*.browser.test.tsx`) with the setup of packages/drive: headless Chromium, its styles, theme and setup
 * file, then this one. vitest.config.ts excludes them.
 */
const config = mergeConfig(driveBrowserConfig, {
    plugins: [v5CompatRouter()],
    optimizeDeps: { rolldownOptions: { plugins: [v5CompatRouter()] } },
    resolve: {
        // As vitest.config.ts: Drive is on the `react19` catalog, so zustand and React come from the app.
        dedupe: [...(getReactTestResolve(import.meta.dirname).dedupe ?? []), 'zustand'],
    },
    test: {
        setupFiles: [`${import.meta.dirname}/vitest.browser.setup.ts`],
    },
});

config.optimizeDeps = {
    ...config.optimizeDeps,
    include: [
        // The dependencies packages/drive prebundles are its own, not the app's: reach them through it.
        ...(config.optimizeDeps?.include ?? []).map((dependency) =>
            dependency.includes(' > ') ? dependency : `@proton/drive > ${dependency}`
        ),
        // Imported only by the search worker, so Vite finds them late and reloads the page mid-run.
        '@proton/proton-foundation-search',
        'comlink',
        'core-js/proposals/array-buffer-base64',
        'core-js/stable',
    ],
};

export default config;
