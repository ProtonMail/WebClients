import { describe } from 'vitest';

import type { FakeVolumeConfig } from '@proton/drive/modules/testing';
import { NotificationsText, type TrashPage } from '@proton/drive/modules/testing/pageObjects';

import { driveTest as test } from '../../utils/tests/driveTest';

// Same data as tests/drive/features/actions/trash/restore-from-trash.test.ts.
const config = {
    trashed: { name: 'test.txt', mime: 'text/plain', state: 'Trashed' },
    trashedWithChildren: {
        name: 'folder',
        state: 'Trashed',
        children: {
            file2: { name: 'test2.txt', mime: 'text/plain', state: 'Trashed' },
            file3: { name: 'test.txt', mime: 'text/plain', state: 'Trashed' },
        },
    },
    deletedFolder: {
        name: 'folder2',
        state: 'Trashed',
        children: {
            file2: { name: 'test2.txt', mime: 'text/plain', state: 'Trashed' },
            file3: { name: 'test.txt', mime: 'text/plain', state: 'Trashed' },
        },
    },
    trashedFile: { name: 'test.txt', mime: 'text/plain', state: 'Trashed' },
    activeFile: { name: 'test.txt', mime: 'text/plain' },
} satisfies FakeVolumeConfig;

const { trashed, trashedWithChildren, deletedFolder, trashedFile, activeFile } = config;

// As the e2e `trashPage.open`, once the app is rendered at /trash.
const waitForTrash = (trashPage: TrashPage) => trashPage.emptyTrashNotification.verifyEmptyTrashVisible();

describe('restore from trash', () => {
    describe('Single folder', () => {
        test.scoped({ url: '/trash', volumeConfig: { trashedWithChildren, trashed } });

        // Same check as e2e restore-from-trash.test.ts "Should succeed with a folder".
        test('restores a folder', async ({ trashPage, notifications, fileBrowser }) => {
            await waitForTrash(trashPage);

            await trashPage.restoreFiles(trashedWithChildren.name);
            await notifications.verifySuccessText(
                `"${trashedWithChildren.name}" ${NotificationsText.restoredFromTrash}`
            );

            await fileBrowser.verifyItemsNotExist(trashedWithChildren.name);
        });

        // Same check as e2e restore-from-trash.test.ts "Should succeed with multiple items including a child file and a parent folder".
        test('restores a folder, then a child file into it', async ({
            trashPage,
            notifications,
            fileBrowser,
            sidebar,
        }) => {
            await waitForTrash(trashPage);

            await trashPage.restoreFiles(trashedWithChildren.name);
            await notifications.verifySuccessText(
                `"${trashedWithChildren.name}" ${NotificationsText.restoredFromTrash}`
            );
            await notifications.waitForNoNotification();

            await trashPage.restoreFiles(trashedWithChildren.children.file2.name);
            await notifications.verifySuccessText(
                `"${trashedWithChildren.children.file2.name}" ${NotificationsText.restoredFromTrash}`
            );

            await fileBrowser.verifyItemsNotExist(trashedWithChildren.name, trashedWithChildren.children.file2.name);

            await sidebar.expandSection('My files');
            await sidebar.doubleClickFolder(trashedWithChildren.name);
            await fileBrowser.verifyItemsExist(trashedWithChildren.children.file2.name);
        });
    });

    describe('Parent deleted', () => {
        test.scoped({ url: '/trash', volumeConfig: { deletedFolder } });

        // Same check as e2e restore-from-trash.test.ts "Should fail when a parent folder has been deleted".
        test('fails when the parent folder is in the trash', async ({ trashPage, notifications }) => {
            await waitForTrash(trashPage);

            await trashPage.restoreFiles(deletedFolder.children.file2.name);

            await notifications.verifyErrorText(NotificationsText.errorRestoreParent);
        });
    });

    describe('Same name file', () => {
        test.scoped({ url: '/trash', volumeConfig: { trashed: trashedFile, active: activeFile } });

        // Same check as e2e restore-from-trash.test.ts "Should fail when a file with the same name exists".
        test('fails when a file with the same name exists', async ({ trashPage, notifications }) => {
            await waitForTrash(trashPage);

            await trashPage.restoreFiles(trashedFile.name);
            await notifications.verifyErrorText(NotificationsText.errorSameName);
        });
    });
});
