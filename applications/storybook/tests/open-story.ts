import { type Page, expect } from '@playwright/test';

const FIXED_DATE_TIME = new Date('2026-01-01T00:00:00Z');

// Storybook's channel events once an entry has rendered, or failed to
const RENDER_EVENTS = ['storyRendered', 'docsRendered', 'storyErrored', 'storyThrewException', 'storyMissing'];
const RENDER_DONE_FLAG = '__storyRenderDone';

/** Opens a Storybook entry on its own and waits until its components, charts included, have rendered. */
export async function openStory(page: Page, id: string) {
    await page.clock.setFixedTime(FIXED_DATE_TIME);
    await page.emulateMedia({ reducedMotion: 'reduce' });

    // Subscribes as soon as Storybook creates its channel, so no event is missed
    await page.addInitScript(
        ({ events, flag }) => {
            const scope = globalThis as unknown as Record<string, unknown>;
            let channel: unknown;
            Object.defineProperty(scope, '__STORYBOOK_ADDONS_CHANNEL__', {
                configurable: true,
                get: () => channel,
                set: (next: { on: (event: string, listener: () => void) => void }) => {
                    channel = next;
                    events.forEach((event) =>
                        next.on(event, () => {
                            scope[flag] = true;
                        })
                    );
                },
            });
        },
        { events: RENDER_EVENTS, flag: RENDER_DONE_FLAG }
    );

    await page.goto(`/iframe.html?id=${id}`);
    await page.addStyleTag({
        content: `
            body svg use {
                animation: none !important;
            }
            body table.docblock-argstable {
                display: none !important;
                overflow: hidden !important;
                visibility: hidden !important;
            }
        `,
    });

    await page.waitForFunction(
        (flag) => (globalThis as unknown as Record<string, unknown>)[flag] === true,
        RENDER_DONE_FLAG
    );
    await page.evaluate(() => document.fonts.ready);

    // Charts draw after rendering, and @proton/charts marks their canvas once drawn
    await page.waitForFunction(() => {
        const canvases = [...document.querySelectorAll('canvas')];

        return (
            canvases.length === 0 || canvases.every((canvas) => canvas.getAttribute('data-chart-rendered') === 'true')
        );
    });
    // Charts resize to their container on the next frames, and until then they can overflow it
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

    await expect(
        page.locator('.sb-errordisplay'),
        `Storybook error page displayed instead of the story`
    ).not.toBeVisible();
}
