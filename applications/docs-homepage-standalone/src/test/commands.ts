// Browser test commands. They run in Node, outside the page, and the tests call them through `commands` from
// "vitest/browser". `context.iframe` is Playwright's, on the tests' page.
import type { BrowserCommandContext } from 'vitest/node';

declare module 'vitest/browser' {
    interface BrowserCommands {
        /** See `tap` in src/test/commands.ts. */
        tap: (selector: string) => Promise<void>;
    }
}

/**
 * Taps the element at `selector`, a locator's `selector`, as a finger does: Vitest's `userEvent` has no tap. Unlike
 * synthetic touch events, a real tap is followed by the click the browser makes from it.
 */
export async function tap(context: BrowserCommandContext, selector: string) {
    await context.iframe.locator(selector).tap();
}
