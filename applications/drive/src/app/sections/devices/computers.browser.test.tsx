import { describe, expect } from 'vitest';
import { userEvent } from 'vitest/browser';

import type { FakeVolumeConfig } from '@proton/drive/modules/testing';
import { NotificationsText } from '@proton/drive/modules/testing/pageObjects';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import { driveTest as test } from '../../utils/tests/driveTest';

// Same data as tests/drive/features/pages/computers.test.ts.
const sidebarConfig = {
    windows: {
        type: 'windows',
        synced: true,
        name: 'RootFolder',
        folders: {
            syncFolder: {
                name: 'SyncFolder',
                children: { folder: { name: 'folder', children: { syncedFile: { name: 'syncedFile.txt' } } } },
            },
            syncFolder2: { name: 'SyncFolder2', children: {} },
        },
    },
} satisfies FakeVolumeConfig;

const navigateConfig = {
    windows: {
        type: 'windows',
        name: 'RootFolder',
        synced: true,
        folders: {
            syncFolder: {
                name: 'deepFolderStructure',
                children: {
                    folder1: {
                        name: 'folder1',
                        children: {
                            folder2: {
                                name: 'folder2',
                                children: {
                                    folder3: {
                                        name: 'folder3',
                                        children: { folder4: { name: 'folder4', children: {} } },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
    },
} satisfies FakeVolumeConfig;

const deleteConfig = {
    mac: {
        type: 'mac',
        synced: true,
        folders: {
            syncFolder: {
                name: 'SyncFolder',
                children: { folder: { name: 'folder', children: { syncedFile: { name: 'syncedFile.txt' } } } },
            },
        },
    },
} satisfies FakeVolumeConfig;
// The default name of a device, as quark gives it.
const deleteDeviceName = 'RootFolder';

const listConfig = {
    alpha: { type: 'mac', name: 'Alpha', folders: {} },
    zeta: { type: 'windows', name: 'Zeta', folders: {} },
} satisfies FakeVolumeConfig;

describe('Computers', () => {
    describe('sidebar', () => {
        test.scoped({ url: '/devices', volumeConfig: sidebarConfig });

        // Same check as e2e computers.test.ts "Single click in sidebar should open computer details".
        test('opens a computer from the sidebar', async ({ sidebar, fileBrowser }) => {
            await sidebar.expandSection('Computers');
            await sidebar.selectFolder(sidebarConfig.windows.name);
            await fileBrowser.waitToFinishLoading();
            await sidebar.verifyFolderData(['SyncFolder', 'SyncFolder2']);
        });
    });

    describe('deep folders', () => {
        test.scoped({ url: '/devices', volumeConfig: navigateConfig });

        // Same check as e2e computers.test.ts "Navigate through breadcrumbs at deep folder levels".
        test('navigates back through the breadcrumbs of a deep folder', async ({ fileBrowser }) => {
            await fileBrowser.openItem(navigateConfig.windows.name);
            await fileBrowser.openItem('deepFolderStructure');
            await fileBrowser.openSubfolder('folder1', 'folder2', 'folder3', 'folder4');

            await fileBrowser.clickBreadcrumb('...');

            await fileBrowser.clickBreadcrumb('folder3');
            await fileBrowser.verifyItemsExist('folder4');
            await fileBrowser.clickBreadcrumb('folder2');
            await fileBrowser.verifyItemsExist('folder3');
        });
    });

    describe('list', () => {
        test.scoped({ url: '/devices', volumeConfig: listConfig });

        test('sorts by name while a device is selected', async ({ fileBrowser }) => {
            await fileBrowser.verifySorted(['Alpha', 'Zeta']);
            await fileBrowser.selectDevice('Alpha');
            await fileBrowser.verifyOnlyItemSelected('Alpha');

            await fileBrowser.sortBy('Name', SORT_DIRECTION.DESC);

            await fileBrowser.verifySorted(['Zeta', 'Alpha']);
            await fileBrowser.verifyOnlyItemSelected('Alpha');
        });

        test('selects one device at a time', async ({ fileBrowser }) => {
            await fileBrowser.selectDevice('Alpha');

            await userEvent.keyboard('{Shift>}');
            await fileBrowser.selectDevice('Zeta');
            await userEvent.keyboard('{/Shift}');
            await fileBrowser.verifyOnlyItemSelected('Zeta');

            await userEvent.keyboard(' ');
            await fileBrowser.verifyNoItemSelected();
        });
    });

    describe('removing a device', () => {
        test.scoped({ url: '/devices', volumeConfig: deleteConfig });

        // Same check as e2e computers.test.ts "Verify device removed".
        test('removes the device once its name is typed', async ({
            computersPage,
            removeDeviceModal,
            notifications,
            fileBrowser,
            drive,
        }) => {
            await computersPage.removeDevice(deleteDeviceName);

            await removeDeviceModal.waitForOpened();

            await removeDeviceModal.enterDeviceName(deleteDeviceName);
            await removeDeviceModal.submit();
            await removeDeviceModal.waitToFinishLoading();

            await notifications.verifySuccessText(NotificationsText.successDeviceRemove);

            await fileBrowser.verifyItemsNotExist(deleteDeviceName);
            // The page hides the device before it is removed: check it is gone, which the e2e test can't.
            expect(await Array.fromAsync(drive.iterateDevices())).toEqual([]);
        });
    });
});
