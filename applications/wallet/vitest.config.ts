import react from '@vitejs/plugin-react';
import path from 'path';
import wasm from 'vite-plugin-wasm';
import { mergeConfig } from 'vitest/config';

import { getReactTestResolve } from '@proton/vitest-config/react';
import { sharedVitestConfig } from '@proton/vitest-config/shared';

export default mergeConfig(sharedVitestConfig, {
    // vite-plugin-wasm only inlines the wasm when it sees a plugin named `vitest`, which v5
    // renamed to namespaced ones. Without the marker it serves an unfetchable dev-server URL.
    plugins: [react(), wasm(), { name: 'vitest' }],
    test: {
        server: {
            deps: {
                /**
                 * Declare TS node_modules to transform
                 */
                // qrcode.react is only installed next to @proton/components, with React 18: inlined, its React import
                // goes through the dedupe below and gets Wallet's React 19
                inline: ['@protontech/crypto', 'qrcode.react'],
            },
        },
        setupFiles: './vitest.setup.ts',
        // Every test file compiles the 29MB andromeda wasm again, outside the JS heap, so each
        // worker passes 2GB whatever --max-old-space-size says. Measured locally: 4 workers
        // 8.4GB 13s, 2 workers 4.8GB 19s, 1 worker 2.7GB 35s.
        maxWorkers: process.env.CI ? 2 : undefined,
    },
    resolve: {
        // Wallet is on the `react19` catalog
        ...getReactTestResolve(__dirname),
        alias: {
            'proton-wallet': path.resolve(__dirname, './src/app'),
        },
    },
});
