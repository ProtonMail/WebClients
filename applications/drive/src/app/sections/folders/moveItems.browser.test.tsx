import { describe } from 'vitest';

import type { FakeVolumeConfig } from '@proton/drive/modules/testing';
import { NotificationsText, type Toolbar, ToolbarButtons } from '@proton/drive/modules/testing/pageObjects';

import { driveTest as test } from '../../utils/tests/driveTest';

// Same data as tests/drive/features/actions/move/move-file.test.ts.
const config = {
    folder: { name: 'folder', children: {} },
    file: { name: 'file.txt', content: { type: 'empty' } },
    folderWithChildren: {
        name: 'folderWithChildren',
        children: { file: { name: 'file.txt', content: { type: 'empty' } } },
    },
} satisfies FakeVolumeConfig;
const { folder, file, folderWithChildren } = config;

// As the e2e `myFilesPage.open`, once the app has loaded.
const openMyFiles = (toolbar: Toolbar) =>
    toolbar.verifySingleButtonState({ button: ToolbarButtons.createNewFolder, visible: true });

describe('Move item to folder', () => {
    test.scoped({ volumeConfig: { folder, file } });

    // Same check as e2e move-file.test.ts "Should succeed to move an item into a new folder created via Create New Folder link".
    test('moves an item into a folder created from the move modal', async ({
        notifications,
        moveToFolderModal,
        fileBrowser,
        toolbar,
    }) => {
        await openMyFiles(toolbar);
        // The e2e test adds Date.now() to the name.
        const newFolderName = 'Folder_1766300000000';

        await fileBrowser.selectItems(file.name);
        await toolbar.openMoveModal();
        await fileBrowser.waitToFinishLoading();

        await moveToFolderModal.verifyCreateNewFolderDisabled();
        await moveToFolderModal.selectFolder('My files');
        await moveToFolderModal.createNewFolder(newFolderName);

        await notifications.verifySuccessText(`"${newFolderName}" ${NotificationsText.successCreate}`);

        await moveToFolderModal.submit();
        await notifications.verifySuccessText(`"${file.name}" ${NotificationsText.successMove}`);
        await moveToFolderModal.waitForClosed();

        await fileBrowser.openItem(newFolderName);
        await fileBrowser.verifyItemsExist(file.name);
    });

    describe('Error case', () => {
        test.scoped({ volumeConfig: { folderWithChildren, file } });

        // Same check as e2e move-file.test.ts "Should show an error when moving to a directory where file with same name exists".
        test('shows an error when moving to a folder with an item of the same name', async ({
            notifications,
            moveToFolderModal,
            fileBrowser,
            toolbar,
        }) => {
            await openMyFiles(toolbar);

            await fileBrowser.selectItems(file.name);
            await toolbar.openMoveModal();
            await fileBrowser.waitToFinishLoading();
            await moveToFolderModal.selectFolder(folderWithChildren.name);

            await moveToFolderModal.submit();

            await notifications.verifyErrorText(NotificationsText.errorSameNameMove);
            // Settled: the move tree store outlives the test.
            await moveToFolderModal.waitForClosed();
        });
    });
});

describe('Move folder', () => {
    // Same data as tests/drive/features/actions/move/move-folder.test.ts.
    test.scoped({ volumeConfig: { folder } });

    // Same check as e2e move-folder.test.ts "Should show error when moving to subfolder of self".
    test('does not move a folder into a subfolder of itself', async ({
        moveToFolderModal,
        notifications,
        fileBrowser,
        toolbar,
    }) => {
        await openMyFiles(toolbar);
        // The e2e test takes a random word of 7 letters (chance.word).
        const newFolder = 'subfldr';

        await fileBrowser.selectItems(folder.name);
        await toolbar.openMoveModal();
        await fileBrowser.waitToFinishLoading();
        await moveToFolderModal.selectFolder(folder.name);

        await moveToFolderModal.createNewFolder(newFolder);

        await notifications.verifySuccessText(`"${newFolder}" ${NotificationsText.successCreate}`);

        await moveToFolderModal.verifySubmitButtonState({ enabled: false });
        await moveToFolderModal.verifyTooltip(`Can't move a folder into itself`);
    });
});
