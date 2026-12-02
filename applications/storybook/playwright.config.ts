import { defineConfig, devices } from '@playwright/test';
import { availableParallelism } from 'node:os';

const TIMEOUT = 10000;

export default defineConfig({
    expect: {
        timeout: TIMEOUT,
        toMatchSnapshot: {
            maxDiffPixels: 15,
            maxDiffPixelRatio: 0.1,
            threshold: 0.2,
        },
        toHaveScreenshot: {
            animations: 'disabled',
            maxDiffPixels: 15,
            maxDiffPixelRatio: 0.1,
            threshold: 0.2,
        },
    },
    projects: [
        // TODO: Find a final list of devices to test on
        {
            name: 'chromium',
            use: { ...devices['Desktop Chrome'] },
            fullyParallel: true,
            testIgnore: 'stories-a11y.test.ts',
        },
        {
            name: 'a11y',
            use: { ...devices['Desktop Chrome'] },
            fullyParallel: true,
            // A retry would only repeat the same violations. A page that fails to load is listed as not scanned
            retries: 0,
            testMatch: 'stories-a11y.test.ts',
        },
    ],
    reporter: 'list',
    retries: 1,
    testDir: './tests',
    testMatch: '*.test.ts',
    timeout: TIMEOUT,
    use: {
        baseURL: 'http://localhost:3000',
    },
    workers: Math.floor(availableParallelism() / 2),
});
