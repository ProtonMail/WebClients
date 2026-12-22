import { describe } from 'vitest';

import type { FakeVolumeConfig } from '@proton/drive/modules/testing';
import type { FileDetailsModal, Toolbar } from '@proton/drive/modules/testing/pageObjects';
import { ContextMenuButtons, ToolbarButtons } from '@proton/drive/modules/testing/pageObjects';

import { driveTest as test } from '../../utils/tests/driveTest';

// Same data as tests/drive/features/show-file-details.test.ts.
const volumeConfig = {
    folder: { name: 'folder', children: {} },
    imageJpg: { name: 'image.jpg', content: { type: 'size', size: '15KB' }, mime: 'image/jpeg' },
} satisfies FakeVolumeConfig;
const { folder, imageJpg } = volumeConfig;

const linkNames = [imageJpg.name, folder.name];

// As the e2e `myFilesPage.open`, once the app has loaded.
const openMyFiles = (toolbar: Toolbar) =>
    toolbar.verifySingleButtonState({ button: ToolbarButtons.createNewFolder, visible: true });

const verifyFolderDetailsModal = async (folderDetailsModal: FileDetailsModal, email: string) => {
    await folderDetailsModal.waitToFinishLoading();
    await folderDetailsModal.verifyHeaderText('Folder details');
    await folderDetailsModal.verifyName(folder.name);
    await folderDetailsModal.verifyCreatedBy(email);
    await folderDetailsModal.verifySignatureAlert({ uploadedBy: email, type: 'folder' });
    await folderDetailsModal.verifyLocation('/My files');
};

const verifyItemsDetailsModal = async (fileDetailsModal: FileDetailsModal, count: number) => {
    await fileDetailsModal.verifyHeaderText('Item details');
    await fileDetailsModal.verifyNumberOfItems(count);
    await fileDetailsModal.verifyTotalSize('15.00 KB');
};

describe('show details', () => {
    test.scoped({ volumeConfig });

    // Same check as e2e show-file-details.test.ts "of one folder via toolbar and via context menu".
    test('of one folder via toolbar and via context menu', async ({
        app,
        fileBrowser,
        toolbar,
        fileDetailsModal,
        contextMenu,
    }) => {
        await openMyFiles(toolbar);

        await fileBrowser.selectItems(folder.name);
        await toolbar.click(ToolbarButtons.details);
        await verifyFolderDetailsModal(fileDetailsModal, app.user.Email);
        await fileDetailsModal.close();

        await fileBrowser.openContextMenu(folder.name);
        await contextMenu.click(ContextMenuButtons.details);
        await verifyFolderDetailsModal(fileDetailsModal, app.user.Email);
    });

    // Same check as e2e show-file-details.test.ts "of multiple links via toolbar and via context menu".
    test('of multiple links via toolbar and via context menu', async ({
        fileBrowser,
        toolbar,
        fileDetailsModal,
        contextMenu,
    }) => {
        await openMyFiles(toolbar);

        await fileBrowser.selectItems(...linkNames);
        await toolbar.click(ToolbarButtons.details);
        await verifyItemsDetailsModal(fileDetailsModal, linkNames.length);
        await fileDetailsModal.close();

        await fileBrowser.selectItems(...linkNames);
        await fileBrowser.openContextMenu(linkNames[0]);
        await contextMenu.click(ContextMenuButtons.details);
        await verifyItemsDetailsModal(fileDetailsModal, linkNames.length);
    });
});
