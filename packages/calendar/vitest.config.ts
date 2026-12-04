import { playwright } from '@vitest/browser-playwright';
import { configDefaults, mergeConfig } from 'vitest/config';

import { sharedVitestConfig } from '@proton/vitest-config/shared';

export default mergeConfig(sharedVitestConfig, {
    // The repo tsconfig preserves JSX for the bundlers, so compile it here.
    oxc: { jsx: { runtime: 'automatic' } },
    test: {
        globals: true,
        server: {
            deps: {
                inline: ['@protontech/crypto'],
            },
        },
        projects: [
            {
                extends: true,
                test: {
                    name: 'jsdom',
                    environment: 'jsdom',
                    setupFiles: ['./vitest.setup.ts'],
                    exclude: [...configDefaults.exclude, 'tests/**'],
                },
            },
            {
                extends: true,
                // OpenPGP rejects jsdom's Uint8Array (another realm), so the tests on real crypto run in a browser.
                define: {
                    'process.env': JSON.stringify({}),
                },
                test: {
                    name: 'browser',
                    include: ['tests/**/*.spec.{js,ts}'],
                    setupFiles: ['./tests/setup.ts'],
                    restoreMocks: true,
                    browser: {
                        enabled: true,
                        provider: playwright({
                            launchOptions: { args: ['--no-sandbox'] },
                        }),
                        headless: true,
                        screenshotFailures: false,
                        instances: [{ browser: 'chromium' }],
                    },
                },
            },
        ],
    },
    resolve: {
        conditions: ['browser'],
    },
});
