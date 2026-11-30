import { playwright } from '@vitest/browser-playwright';
import { mergeConfig } from 'vitest/config';

import { sharedVitestConfig } from '@proton/vitest-config/shared';

// The IPC origin checks compare `event.source.parent` with `window`, which only holds in a real browser, not in jsdom.
export default mergeConfig(sharedVitestConfig, {
    define: {
        'process.env': JSON.stringify({}),
    },
    test: {
        browser: {
            enabled: true,
            provider: playwright({
                launchOptions: { args: ['--no-sandbox'] },
            }),
            headless: true,
            screenshotFailures: false,
            instances: [{ browser: 'chromium' }],
        },
        restoreMocks: true,
    },
});
