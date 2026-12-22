import { describe } from 'vitest';

import type { FakeVolumeConfig } from '@proton/drive/modules/testing';
import { ToolbarButtons } from '@proton/drive/modules/testing/pageObjects';

import { driveTest as test } from '../../utils/tests/driveTest';

// As RemoteFiles.computers.myDevice1, the device of the e2e test user.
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
                },
            },
        },
    },
} satisfies FakeVolumeConfig;
const { name: deviceName, folders } = config.myDevice1;
const { syncFolder } = folders;

describe('Share a link from a computer', () => {
    test.scoped({ url: '/devices', volumeConfig: config });

    // Same check as e2e computers-share-file.test.ts "synced folder can be shared".
    test('shares a synced folder', async ({ computersPage, shareModal, fileBrowser, toolbar, fileDetailsModal }) => {
        await fileBrowser.openItem(deviceName);

        await computersPage.shareLink(syncFolder.name);
        await shareModal.close();
        await fileBrowser.verifySharedIconNextToItem(syncFolder.name);

        // As the e2e afterEach.
        await toolbar.click(ToolbarButtons.details);
        await fileDetailsModal.waitToFinishLoading();
        await fileDetailsModal.verifyShared(true);
    });
});
