import { describe } from 'vitest';

import type { FakeVolumeConfig } from '@proton/drive/modules/testing';
import type { FileBrowser, RevisionsModal } from '@proton/drive/modules/testing/pageObjects';
import { ContextMenuButtons, TransferStatus } from '@proton/drive/modules/testing/pageObjects';

import { driveTest as test } from '../../utils/tests/driveTest';

// The e2e tests make a previous version by uploading the file again; the fake volume seeds them.
const imageJpg = {
    name: 'image.jpg',
    mime: 'image/jpeg',
    content: { type: 'size', size: '151B' },
    revisions: [{ creationTime: '2023-05-10T12:00:00Z' }, { creationTime: '2023-06-15T12:00:00Z' }],
} as const;
const text = {
    name: 'file.txt',
    mime: 'text/plain',
    content: { type: 'text', value: 'hello!' },
    revisions: [{ creationTime: '2023-06-15T12:00:00Z' }],
} as const;

// As the e2e `beforeEach`: opens the version history of the file.
const openVersionHistory = async (
    fileBrowser: FileBrowser,
    revisionModal: RevisionsModal,
    name: string = imageJpg.name
) => {
    await fileBrowser.openContextMenu(name);
    await revisionModal.openVersionHistory();
};

describe('revisions', () => {
    test.scoped({ volumeConfig: { imageJpg } satisfies FakeVolumeConfig });

    // Decision table, owner of a free plan: upgrade banner; the current version can't be restored or deleted.
    // Same check as e2e revisions.test.ts "upgrade banner and context menus".
    test('upgrade banner and context menus', async ({ fileBrowser, revisionModal }) => {
        await openVersionHistory(fileBrowser, revisionModal);
        await revisionModal.verifyUpgradeBanner();
        await revisionModal.verifyUpgradeButtonLink();
        await revisionModal.verifyPreviousRevisionsCount(2);

        await revisionModal.openCurrentRevisionContextMenu();
        await revisionModal.verifyContextMenuItems(
            ContextMenuButtons.preview,
            ContextMenuButtons.details,
            ContextMenuButtons.download
        );
        await revisionModal.closeRevisionContextMenu();

        const revisionTime = await revisionModal.getPreviousRevisionTime();
        await revisionModal.openPreviousRevisionContextMenu(revisionTime);
        await revisionModal.verifyContextMenuItems(
            ContextMenuButtons.preview,
            ContextMenuButtons.details,
            ContextMenuButtons.download,
            ContextMenuButtons.revisionsRestore,
            ContextMenuButtons.revisionsDelete
        );
    });

    // State transition, previous → current: shown at once, then as the backend applies it after a reopen.
    // Same check as e2e revisions.test.ts "restore previous revision".
    test('restore previous revision', async ({ fileBrowser, revisionModal, notifications }) => {
        await openVersionHistory(fileBrowser, revisionModal);
        const revisionTime = await revisionModal.getPreviousRevisionTime();

        await revisionModal.openPreviousRevisionContextMenu(revisionTime);
        await revisionModal.restoreSelectedRevision();
        await notifications.verifySuccessText('Version is restored');
        // Before the backend applies the restore: the replaced version joins the previous ones.
        await revisionModal.verifyCurrentRevisionTime(revisionTime);
        await revisionModal.verifyPreviousRevisionsCount(3);

        // As the backend: the restored version is a new copy, and the earlier ones all stay.
        await revisionModal.closeVersionHistory();
        await openVersionHistory(fileBrowser, revisionModal);
        await revisionModal.verifyPreviousRevisionsCount(3);
    });

    // State transition, previous → deleted: gone at once, and still gone after a reopen.
    // Same check as e2e revisions.test.ts "delete previous revision".
    test('delete previous revision', async ({ fileBrowser, revisionModal, notifications }) => {
        await openVersionHistory(fileBrowser, revisionModal);
        const revisionTime = await revisionModal.getPreviousRevisionTime();

        await revisionModal.openPreviousRevisionContextMenu(revisionTime);
        await revisionModal.deleteRevision();
        await notifications.verifySuccessText('Version is deleted');
        await revisionModal.verifyDeletedRevision(revisionTime);
        await revisionModal.verifyPreviousRevisionsCount(1);

        await revisionModal.closeVersionHistory();
        await openVersionHistory(fileBrowser, revisionModal);
        await revisionModal.verifyDeletedRevision(revisionTime);
        await revisionModal.verifyPreviousRevisionsCount(1);
    });

    // Use case: download a previous version. Which bytes it got is checked by the e2e test: the UI does not show them.
    // Same check as e2e revisions.test.ts "download previous revision".
    test('download previous revision', async ({ fileBrowser, revisionModal, contextMenu, transferManager }) => {
        await openVersionHistory(fileBrowser, revisionModal);
        const revisionTime = await revisionModal.getPreviousRevisionTime();

        await revisionModal.openPreviousRevisionContextMenu(revisionTime);
        await contextMenu.click(ContextMenuButtons.download);
        await revisionModal.closeVersionHistory();

        await transferManager.waitUntilAllTransfersCompleted({ name: imageJpg.name, size: 151 });
        await transferManager.verifyTransferStatus(imageJpg.name, TransferStatus.downloaded);
        await transferManager.verifyHeaderText(TransferStatus.done);
    });
});

describe('revisions of a previewable file', () => {
    test.scoped({ volumeConfig: { text } satisfies FakeVolumeConfig });

    // Use case: preview a previous version, then download it from the preview.
    // Same check as e2e revisions.test.ts "preview previous revision", which does not check the download.
    test('preview previous revision', async ({
        fileBrowser,
        revisionModal,
        contextMenu,
        previewPage,
        transferManager,
    }) => {
        await openVersionHistory(fileBrowser, revisionModal, text.name);
        const revisionTime = await revisionModal.getPreviousRevisionTime();

        await revisionModal.openPreviousRevisionContextMenu(revisionTime);
        await contextMenu.click(ContextMenuButtons.preview);
        await previewPage.verifyDate();
        await previewPage.download();
        await transferManager.waitUntilAllTransfersCompleted({ name: text.name, size: 6 });
        await transferManager.verifyTransferStatus(text.name, TransferStatus.downloaded);
        await previewPage.close();
    });
});
