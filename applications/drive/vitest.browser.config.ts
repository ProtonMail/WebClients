import { mergeConfig } from 'vitest/config';

import driveBrowserConfig from '@proton/drive/vitest.browser.config';
import { getReactTestResolve } from '@proton/vitest-config/react';

/**
 * Browser tests (`*.browser.test.tsx`) with the setup of packages/drive: headless Chromium, its styles and theme, its
 * setup file, then this one. vitest.config.ts excludes them.
 */
const config = mergeConfig(driveBrowserConfig, {
    resolve: {
        // As vitest.config.ts: Drive is on the `react19` catalog, so zustand and React come from the app.
        dedupe: [...(getReactTestResolve(import.meta.dirname).dedupe ?? []), 'zustand'],
    },
    test: {
        setupFiles: [`${import.meta.dirname}/vitest.browser.setup.ts`],
    },
});

// The dependencies packages/drive prebundles are its own, not the app's: reach them through it.
config.optimizeDeps = {
    ...config.optimizeDeps,
    include: config.optimizeDeps?.include?.map((dependency) =>
        dependency.includes(' > ') ? dependency : `@proton/drive > ${dependency}`
    ),
};

export default config;
