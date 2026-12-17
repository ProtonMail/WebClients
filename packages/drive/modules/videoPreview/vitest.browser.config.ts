import { fileURLToPath } from 'node:url';
import { loadConfigFromFile } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(async (env) => {
    // A static import brings Playwright's Electron DOM types into Drive's type checks.
    const baseConfigPath = fileURLToPath(new URL('../../vitest.browser.config.ts', import.meta.url));
    const base = await loadConfigFromFile(env, baseConfigPath);
    if (!base) {
        throw new Error('Could not load the Drive browser test config');
    }
    const { config } = base;
    return {
        ...config,
        test: {
            ...config.test,
            include: ['modules/videoPreview/*.browser.test.ts'],
            browser: {
                ...config.test?.browser,
                instances: [{ browser: 'chromium' }, { browser: 'firefox' }, { browser: 'webkit' }],
            },
        },
    };
});
