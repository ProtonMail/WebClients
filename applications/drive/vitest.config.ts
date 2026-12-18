import react from '@vitejs/plugin-react';
import { mergeConfig } from 'vitest/config';

import { getReactTestResolve } from '@proton/vitest-config/react';
import { sharedVitestConfig } from '@proton/vitest-config/shared';

// These files run real OpenPGP or build DOMExceptions, which need the realm of Node and not the one of a vm context
const FORKS_FILES = [
    'src/app/legacy/store/_shares/useLockedVolume/*.test.{ts,tsx}',
    'src/app/modules/download/DownloadManager.test.ts',
    'src/app/modules/download/utils/handleError.test.ts',
    'src/app/modules/fileSaver/fileSaver.test.ts',
    'src/app/modules/search/internal/mainThread/CryptoProxyBridge.test.ts',
    'src/app/utils/telemetry.test.ts',
];

export default mergeConfig(sharedVitestConfig, {
    plugins: [react()],
    resolve: {
        // Drive is on the `react19` catalog. zustand is installed once per React version too, and @proton/drive's stores
        // use it: without its dedupe they load the React 18 copy, and miss the zustand mock of vitest.setup.ts
        dedupe: [...(getReactTestResolve(__dirname).dedupe ?? []), 'zustand'],
    },
    test: {
        setupFiles: ['./vitest.setup.ts'],
        server: {
            deps: {
                // @tanstack/react-virtual is only installed next to @proton/drive, with React 18: inlined, its React
                // import goes through the dedupe above and gets Drive's React 19
                inline: ['@protontech/crypto', '@tanstack/react-virtual'],
            },
        },
        projects: [
            {
                extends: true,
                test: {
                    name: 'vm',
                    // vm contexts avoid re-creating the whole module graph and the DOM for every file; the Node globals
                    // missing from the context are restored in vitest.setup.ts
                    pool: 'vmThreads',
                    // vm contexts can leak memory: recycle a worker once it grows past this limit
                    vmMemoryLimit: '400MB',
                    // `*.browser.test.*` run in Chromium with vitest.browser.config.ts.
                    exclude: ['**/node_modules/**', '**/*.browser.test.{ts,tsx}', ...FORKS_FILES],
                },
            },
            {
                extends: true,
                test: {
                    name: 'forks',
                    include: FORKS_FILES,
                },
            },
        ],
    },
});
