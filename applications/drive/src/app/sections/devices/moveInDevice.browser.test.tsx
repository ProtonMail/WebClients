import { describe } from 'vitest';

import type { FakeVolumeConfig } from '@proton/drive/modules/testing';
import { NotificationsText, Section } from '@proton/drive/modules/testing/pageObjects';

import { driveTest as test } from '../../utils/tests/driveTest';

// Same data as RemoteFiles.computers.myDevice1 (tests/drive/data/files.ts), the device of the e2e user.
const config = {
    myDevice1: {
        type: 'windows',
        synced: true,
        name: 'MyDevice1',
        folders: {
            syncFolder: {
                name: 'syncFolder',
                children: {
                    file1: { name: 'file1', mime: 'text/plain', content: { type: 'size', size: '75B' } },
                    file2: { name: 'file2', mime: 'text/plain', content: { type: 'size', size: '75B' } },
                    presentationPdf: {
                        name: 'presentation.pdf',
                        mime: 'application/pdf',
                        content: { type: 'size', size: '13020B' },
                    },
                    picWithThumbnailJpg: {
                        name: 'picWithThumbnail.jpg',
                        mime: 'image/jpeg',
                        content: { type: 'size', size: '16177B' },
                    },
                    picWithoutThumbnailJpg: {
                        name: 'picWithoutThumbnail.jpg',
                        mime: 'image/jpeg',
                        content: { type: 'size', size: '13025B' },
                    },
                },
            },
            syncFolder3: {
                name: 'syncFolder3',
                children: {
                    file3: { name: 'file3', mime: 'text/plain', content: { type: 'size', size: '68B' } },
                    folder: { name: 'folder', children: {} },
                },
            },
        },
    },
} satisfies FakeVolumeConfig;
const deviceName = config.myDevice1.name;
const { syncFolder, syncFolder3 } = config.myDevice1.folders;

describe('Moving inside devices', () => {
    test.scoped({ url: '/devices', volumeConfig: config, featureFlags: ['DriveWebMoveCopyModal'] });

    // Same check as e2e move-computers.test.ts "Move a file via toolbar".
    test('moves a file via the toolbar', async ({ moveToFolderModal, notifications, fileBrowser }) => {
        // As the e2e `beforeEach`.
        await fileBrowser.openItem(deviceName);

        await fileBrowser.openItem(syncFolder3.name);
        await moveToFolderModal.moveToFolder([syncFolder3.children.file3.name], {
            folderToMoveTo: syncFolder.name,
            root: deviceName,
        });
        await notifications.verifySuccessText(`"${syncFolder3.children.file3.name}" ${NotificationsText.successMove}`);
        await fileBrowser.verifyItemsNotExist(syncFolder3.children.file3.name);
    });

    // Same check as e2e move-computers.test.ts "Move a folder via context menu".
    test('moves a folder via the context menu', async ({
        computersPage,
        fileBrowser,
        moveToFolderModal,
        notifications,
    }) => {
        // As the e2e `beforeEach`.
        await fileBrowser.openItem(deviceName);

        await fileBrowser.openItem(syncFolder3.name);

        // The e2e test takes a random word of 10 letters (chance.word).
        const folderName = 'newfolders';
        await computersPage.createFolder(folderName);
        await notifications.verifySuccessText(`"${folderName}" ${NotificationsText.successCreate}`);
        await fileBrowser.verifyItemsExist(folderName);

        await moveToFolderModal.moveToFolder(
            [folderName],
            { folderToMoveTo: syncFolder.name, root: deviceName },
            Section.context
        );
        await notifications.verifySuccessText(`"${folderName}" ${NotificationsText.successMove}`);
        await fileBrowser.verifyItemsNotExist(folderName);
    });
});
