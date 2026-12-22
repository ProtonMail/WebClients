import { describe } from 'vitest';

import type { FakeVolumeConfig } from '@proton/drive/modules/testing';
import { ContextMenuButtons, MyFilesToolbarBtns } from '@proton/drive/modules/testing/pageObjects';

import { driveTest as test } from '../../utils/tests/driveTest';

// Same data as tests/drive/features/share/url/my-files-sharing-buttons.test.ts.
const config = {
    folder: { name: 'file.html', children: {} },
    shared: { name: 'shared.txt', mime: 'text/plain', share: { shareUrl: { permission: 'read' } } },
    expiredShare: {
        name: 'expiredShared.txt',
        mime: 'text/plain',
        share: { shareUrl: { permission: 'read', expiresIn: 0 } },
    },
    sharedFolder: {
        name: 'sharedFolder',
        children: {
            file: { name: 'text.txt', share: { shareUrl: { permission: 'read', expiresIn: 0 } } },
        },
        share: { shareUrl: { permission: 'read' } },
    },
} satisfies FakeVolumeConfig;
const { folder, shared, expiredShare, sharedFolder } = config;

// As the e2e `ButtonsText`.
const ButtonsText = { getLink: 'Share', copyLink: 'Copy link' };

describe('Sharing buttons in My files', () => {
    describe('Non shared folder', () => {
        test.scoped({ volumeConfig: { folder } });

        // Same check as e2e my-files-sharing-buttons.test.ts "'Get link', available for items via: toolbar, context menu, More button".
        test('offers to share a folder from the toolbar, the context menu and the More button', async ({
            contextMenu,
            fileBrowser,
            myFilesPage,
        }) => {
            await fileBrowser.selectItems(folder.name);
            await myFilesPage.verifyToolbarState(MyFilesToolbarBtns.singleFolderSelected);

            await fileBrowser.openContextMenu(folder.name);
            await contextMenu.verifyButton(ContextMenuButtons.shareLink, ButtonsText.getLink);
            await contextMenu.close();

            await fileBrowser.openMoreButton(folder.name);
            await contextMenu.verifyButton(ContextMenuButtons.shareLink, ButtonsText.getLink);
            await contextMenu.close();
        });
    });

    describe('Shared file', () => {
        test.scoped({ volumeConfig: { shared } });

        // Same check as e2e my-files-sharing-buttons.test.ts "'Manage share' available for Active shared items via: toolbar, context menu, more button".
        test('offers to manage the share of a shared file, and opens it from the share icon', async ({
            fileBrowser,
            myFilesPage,
            contextMenu,
            shareLinkModal,
        }) => {
            await fileBrowser.selectItems(shared.name);
            await myFilesPage.verifyToolbarState(MyFilesToolbarBtns.singleSharedFileSelected);

            await fileBrowser.openContextMenu(shared.name);
            await contextMenu.verifyButton(ContextMenuButtons.shareLink, ButtonsText.getLink);
            await contextMenu.close();

            await fileBrowser.verifySharedIconNextToItem(shared.name);
            await fileBrowser.openShareModalFromIcon(shared.name);
            await shareLinkModal.waitForOpened();
            await shareLinkModal.close();

            await fileBrowser.openMoreButton(shared.name);
            await contextMenu.verifyButton(ContextMenuButtons.shareLink, ButtonsText.getLink);
            await contextMenu.close();
        });
    });

    describe('Expired share', () => {
        test.scoped({ volumeConfig: { expiredShare } });

        // Same check as e2e my-files-sharing-buttons.test.ts "'Manage share' available for Expired shared items via: toolbar, context menu, more button".
        test('offers to manage the share of a file whose link has expired', async ({
            fileBrowser,
            myFilesPage,
            contextMenu,
        }) => {
            await fileBrowser.selectItems(expiredShare.name);
            await myFilesPage.verifyToolbarState(MyFilesToolbarBtns.singleSharedFileSelected);

            await fileBrowser.openContextMenu(expiredShare.name);
            await contextMenu.verifyButton(ContextMenuButtons.shareLink, ButtonsText.getLink);
            await contextMenu.close();

            await fileBrowser.openMoreButton(expiredShare.name);
            await contextMenu.verifyButton(ContextMenuButtons.shareLink, ButtonsText.getLink);
            await contextMenu.close();
        });
    });

    describe('Shared folder', () => {
        test.scoped({ volumeConfig: { sharedFolder } });

        // Same check as e2e my-files-sharing-buttons.test.ts "Open share modal button available for all shared items via: context menu, more button".
        test('offers to copy the link of a shared folder, and shows the share of its expired file', async ({
            toolbar,
            fileBrowser,
            contextMenu,
        }) => {
            await fileBrowser.selectItems(sharedFolder.name);

            // For folder only 8 buttons should be shown (excluding the copy link which doesn't exist)
            await toolbar.verifyActionCount(8);

            await fileBrowser.openContextMenu(sharedFolder.name);
            await contextMenu.verifyButton(ContextMenuButtons.copyLink, ButtonsText.copyLink);
            await contextMenu.close();

            await fileBrowser.openMoreButton(sharedFolder.name);
            await contextMenu.verifyButton(ContextMenuButtons.copyLink, ButtonsText.copyLink);
            await contextMenu.close();

            await fileBrowser.openItem(sharedFolder.name);
            // expired file
            await fileBrowser.verifySharedIconNextToItem(sharedFolder.children.file.name, { visible: true });
        });
    });
});
