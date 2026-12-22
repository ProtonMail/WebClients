import { describe } from 'vitest';

import type { FileBrowser, MyFilesPage, Notifications, Toolbar } from '@proton/drive/modules/testing/pageObjects';
import { NotificationsText, Section, ToolbarButtons } from '@proton/drive/modules/testing/pageObjects';

import { driveTest as test } from '../../utils/tests/driveTest';

// The e2e test takes random words of these lengths (chance.word).
const word = (length: number) => 'abcdefghijklmnopqrstuvwxyz'.repeat(Math.ceil(length / 26)).slice(0, length);

// As the e2e `myFilesPage.open`, once the app has loaded.
const openMyFiles = (toolbar: Toolbar) =>
    toolbar.verifySingleButtonState({ button: ToolbarButtons.createNewFolder, visible: true });

// As the e2e `testCreateFolder`.
const testCreateFolder = async (
    notifications: Notifications,
    myFilesPage: MyFilesPage,
    fileBrowser: FileBrowser,
    folderName: string
) => {
    await Promise.all([
        myFilesPage.createFolder(folderName),
        notifications.verifySuccessText(
            `"${folderName.length > 29 ? folderName.substring(0, 29).concat('…') : folderName}" ${NotificationsText.successCreate}`
        ),
    ]);
    await fileBrowser.verifyItemsExist(folderName);
};

describe('create folder', () => {
    // Same check as e2e create-folder.test.ts "should create a folder from sidebar".
    test('creates a folder from the sidebar', async ({ notifications, fileBrowser, myFilesPage, toolbar }) => {
        await openMyFiles(toolbar);

        const folderName = word(20);
        await myFilesPage.createFolder(folderName, Section.CTA);
        await notifications.verifySuccessText(`"${folderName}" ${NotificationsText.successCreate}`);
        await fileBrowser.verifyItemsExist(folderName);
    });

    // Same check as e2e create-folder.test.ts "should allow to save with special characters in name except slash".
    test('creates a folder with special characters in its name', async ({
        myFilesPage,
        notifications,
        fileBrowser,
        toolbar,
    }) => {
        await openMyFiles(toolbar);

        const folderName = '.folder-name.‎ ‎..name*.';
        await myFilesPage.createFolder(folderName);
        await notifications.verifySuccessText(`"${folderName}" ${NotificationsText.successCreate}`);
        await fileBrowser.verifyItemsExist(folderName);
    });

    // Same check as e2e create-folder.test.ts "should create a folder with existing name but different case letters".
    test('creates a folder with the name of another one in a different case', async ({
        notifications,
        myFilesPage,
        fileBrowser,
        toolbar,
    }) => {
        await openMyFiles(toolbar);

        const folderName = word(20);
        const folderNameUpperCase = folderName.toUpperCase();
        await testCreateFolder(notifications, myFilesPage, fileBrowser, folderName);
        await notifications.waitForNoNotification();
        await testCreateFolder(notifications, myFilesPage, fileBrowser, folderNameUpperCase);
    });

    // Same check as e2e create-folder.test.ts "should show error when name already exists".
    test('shows an error when the name already exists', async ({
        notifications,
        myFilesPage,
        fileBrowser,
        toolbar,
    }) => {
        await openMyFiles(toolbar);

        const folderName = word(20);
        await testCreateFolder(notifications, myFilesPage, fileBrowser, folderName);
        await myFilesPage.tryCreateFolder(folderName);
        await notifications.verifyErrorText(NotificationsText.errorCreate);
    });

    // Same check as e2e create-folder.test.ts "Max length is 255 characters".
    test('creates a folder with a name of 255 characters at most', async ({
        myFilesPage,
        createFolderModal,
        notifications,
        fileBrowser,
        toolbar,
    }) => {
        await openMyFiles(toolbar);

        const folderName = word(353);
        const folderNameCorrect = word(255);

        await myFilesPage.tryCreateFolder('');
        await createFolderModal.waitForOpened();
        await createFolderModal.close();

        await myFilesPage.tryCreateFolder(folderName);
        await createFolderModal.verifyErrorText('Name must be 255 characters long at most');
        await createFolderModal.waitForOpened();
        await createFolderModal.close();

        await testCreateFolder(notifications, myFilesPage, fileBrowser, folderNameCorrect);
    });
});
