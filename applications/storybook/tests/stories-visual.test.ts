import { expect, test } from '@playwright/test';

import { getStorybooIds } from './get-storybook-ids';
import { openStory } from './open-story';

const ids = getStorybooIds();

test.describe('visual tests', () => {
    for (const id of ids) {
        // NOTE: this is necessary otherwise the snapshot file name will be invalid
        const testName = id.toLowerCase().replaceAll('-', '_');

        test(testName, async ({ page }) => {
            await openStory(page, id);

            await expect(page).toHaveScreenshot({
                animations: 'disabled',
                fullPage: true,
                mask: [page.locator('#anchor--components-promotion-button--responsive')],
            });
        });
    }
});
