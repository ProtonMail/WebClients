import { expect, test } from '@playwright/test';

import { getStorybooIds } from './get-storybook-ids';
import { openStory } from './open-story';

const ids = getStorybooIds();

// MDX code examples load their highlighter after Storybook emits the docs render event.
const codeExampleCounts: Partial<Record<string, number>> = {
    'core-concepts-layers-management--docs': 1,
    'core-concepts-theming-explanations--docs': 5,
    'core-concepts-theming-taxonomy--docs': 11,
    'css-utilities-cursor--docs': 1,
    'css-utilities-position--docs': 2,
};

test.describe('visual tests', () => {
    for (const id of ids) {
        // NOTE: this is necessary otherwise the snapshot file name will be invalid
        const testName = id.toLowerCase().replaceAll('-', '_');

        test(testName, async ({ page }) => {
            await openStory(page, id);

            const codeExampleCount = codeExampleCounts[id];
            if (codeExampleCount !== undefined) {
                await expect(page.getByRole('button', { name: 'Copy', exact: true })).toHaveCount(codeExampleCount);
            }

            if (id === 'atoms-modal--docs') {
                // The prop tabs fit at this viewport, but Storybook can leave both scroll buttons visible.
                await page.addStyleTag({
                    content: `
                        [data-show-scroll-buttons]:has([role="tablist"]) {
                            margin-inline-end: 0 !important;
                        }
                        [data-show-scroll-buttons] > :has(> [aria-label="Scroll backward"], > [aria-label="Scroll forward"]) {
                            display: none;
                        }
                    `,
                });
            }

            await expect(page).toHaveScreenshot({
                animations: 'disabled',
                fullPage: true,
                mask: [page.locator('#anchor--components-promotion-button--responsive')],
            });
        });
    }
});
