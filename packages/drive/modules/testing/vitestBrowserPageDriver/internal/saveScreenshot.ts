import { inject } from 'vitest';
import { type Locator, page } from 'vitest/browser';

declare module 'vitest' {
    interface ProvidedContext {
        // Set by vitest.browser.config.ts from DRIVE_BROWSER_MEDIA_DIR.
        driveBrowserMediaDir?: string;
    }
}

declare module 'vitest/browser' {
    interface BrowserCommands {
        // vitest.browser.config.ts: saves the video of the current test file, with media on.
        saveVideo: () => Promise<void>;
    }
}

/**
 * Saves `<DRIVE_BROWSER_MEDIA_DIR>/<name>.webp`, cropped to `element` or of the whole test page, for merge request
 * screenshots (`test:media`). WebP, lossless and lighter than PNG: Playwright picks the format from the extension.
 * Does nothing without DRIVE_BROWSER_MEDIA_DIR, so a test can keep the call.
 * A locator, not an Element: Vitest ignores the crop for an Element.
 *
 * @public - for merge request media: tests call it while preparing one, so it may have no caller in between
 */
export const saveScreenshot = async (name: string, element?: Locator) => {
    const mediaDir = inject('driveBrowserMediaDir');
    if (!mediaDir) {
        return;
    }
    await page.screenshot({ path: `${mediaDir}/${name}.webp`, element });
};
