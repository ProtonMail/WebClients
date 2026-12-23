import { beforeAll, describe, expect } from 'vitest';

import type { FakeVolumeItem } from '@proton/drive/modules/testing';
import { ContextMenuButtons, NotificationsText, ToolbarButtons } from '@proton/drive/modules/testing/pageObjects';

import { driveTest as test } from '../../utils/tests/driveTest';
import { useSharedByMeStore } from './useSharedByMe.store';

// Same data as tests/drive/features/share/url/shared-links-stop-sharing.test.ts.
const stopSharedHtml = {
    name: 'stopShared.html',
    mime: 'text/html',
    share: { shareUrl: { permission: 'read' } },
} as const;

// Same data as tests/drive/features/share/url/shared-links-share-file.test.ts: predefinedFiles.protonLogoImage, renamed.
const itemToShareJpg = {
    name: 'itemToShare.jpg',
    mime: 'image/jpeg',
    content: { type: 'size', size: '15KB' },
} satisfies FakeVolumeItem;

describe('Shared links page', () => {
    describe('stop sharing', () => {
        test.scoped({ url: '/shared-urls', volumeConfig: { stopSharedHtml } });

        // Same check as e2e shared-links-stop-sharing.test.ts "via context menu".
        test('stops sharing an item from its context menu', async ({
            drive,
            notifications,
            sharedLinksPage,
            fileBrowser,
            contextMenu,
        }) => {
            await fileBrowser.openContextMenu(stopSharedHtml.name);
            await contextMenu.click(ContextMenuButtons.stopShare);
            await sharedLinksPage.stopSharingModal.submit();
            await sharedLinksPage.stopSharingModal.waitForClosed();
            await notifications.verifyText(NotificationsText.stopShare);
            await fileBrowser.verifyItemsNotExist(stopSharedHtml.name);
            expect(await drive.getSharingInfo('volume~stopSharedHtml')).toBeUndefined();
        });

        // Same check as e2e shared-links-stop-sharing.test.ts "item from shared links".
        // Same check as e2e shared-links-stop-sharing.test.ts "file via toolbar".
        test('stops sharing a file from the toolbar', async ({
            drive,
            notifications,
            sharedLinksPage,
            fileBrowser,
            toolbar,
        }) => {
            await fileBrowser.selectItems(stopSharedHtml.name);
            await toolbar.click(ToolbarButtons.stopShare);
            await sharedLinksPage.stopSharingModal.submit();
            await sharedLinksPage.stopSharingModal.waitForClosed();
            await notifications.verifyText(NotificationsText.stopShare);
            await fileBrowser.verifyItemsNotExist(stopSharedHtml.name);
            expect(await drive.getSharingInfo('volume~stopSharedHtml')).toBeUndefined();
        });
    });

    describe('share file', () => {
        describe('Single file', () => {
            test.scoped({ url: '/shared-urls', volumeConfig: { itemToShareJpg } });

            // Same check as e2e shared-links-share-file.test.ts "is successfully shared".
            test('shares a file picked from My files, which then shows in the list', async ({
                drive,
                sharedLinksPage,
                fileBrowser,
            }) => {
                await fileBrowser.verifyItemsNotExist(itemToShareJpg.name);
                await sharedLinksPage.shareLinkFromModal({ itemPath: [itemToShareJpg.name], location: 'My files' });
                await fileBrowser.verifyItemsExist(itemToShareJpg.name);
                expect((await drive.getSharingInfo('volume~itemToShareJpg'))?.urlAccess).toBeDefined();
            });
        });
    });
});

describe('Large listing', () => {
    const items = Object.fromEntries(
        Array.from({ length: 100 }, (_, index) => [
            'file' + index,
            { ...stopSharedHtml, name: 'file' + index + '.txt' },
        ])
    );
    test.scoped({ url: '/shared-urls', volumeConfig: items });

    let writes = 0;
    beforeAll(() =>
        useSharedByMeStore.subscribe((state, previous) => {
            if (state.sharedByMeItems.size > previous.sharedByMeItems.size) {
                writes++;
            }
        })
    );

    test('loads every file in a large listing', async () => {
        await expect.poll(() => useSharedByMeStore.getState().sharedByMeItems.size).toBe(100);
        expect(writes).toBeLessThan(100);
    });
});
