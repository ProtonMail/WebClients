import { describe } from 'vitest';

import type { FakeVolumeConfig } from '@proton/drive/modules/testing';
import { ToolbarButtons, TransferStatus } from '@proton/drive/modules/testing/pageObjects';

import { driveTest as test } from '../../utils/tests/driveTest';

const MB = 1024 * 1024;

// Same files as predefinedFiles of @tpe/quark-client, used by tests/drive/features/download.
const pdf = { name: 'presentation.pdf', mime: 'application/pdf', content: { type: 'size', size: '13020B' } } as const;
const image = { name: 'image.jpg', mime: 'image/jpeg', content: { type: 'size', size: '15810B' } } as const;

const bigFile = { name: 'bigFile.txt', content: { type: 'size', size: '150MB' } } as const;

// A transfer to wait for, as the e2e tests give it: the file and its size in bytes.
const transfer = (name: string, size: number, expectFailure = false) => ({ name, size, expectFailure });
const pdfTransfer = transfer(pdf.name, 13020);
const imageTransfer = transfer(image.name, 15810);

describe('download', () => {
    describe('multiple', () => {
        const image2 = { ...image, name: 'image2.jpg' };
        test.scoped({ volumeConfig: { pdf, image, image2 } satisfies FakeVolumeConfig });

        // Same check as e2e download-file.test.ts "should download multiple files one by one".
        test('downloads multiple files one by one', async ({ myFilesPage, transferManager }) => {
            const files = [pdf, image, image2];
            for (const file of files) {
                await myFilesPage.initiateDownload(file.name);
            }

            await transferManager.waitUntilAllTransfersCompleted(
                pdfTransfer,
                imageTransfer,
                transfer(image2.name, 15810)
            );
            await transferManager.verifyZipTransfer({ isZip: false });

            await transferManager.verifyHeaderText(TransferStatus.done);
        });
    });
});

describe('cancel download', () => {
    describe('single file', () => {
        test.scoped({ volumeConfig: { bigFile } satisfies FakeVolumeConfig });

        // Same check as e2e cancel-download.test.ts "should cancel a file download".
        test('cancels a file download', async ({ downloads, transferManager, myFilesPage }) => {
            // The e2e file is big enough to be still downloading.
            downloads.behaviour = 'hang';

            await myFilesPage.initiateDownload(bigFile.name);
            await transferManager.waitUntilTransferRowInProgress(bigFile.name);
            await transferManager.clickTransferRowCancel(bigFile.name);

            await transferManager.verifyTransferStatus(bigFile.name, TransferStatus.canceled);
            await transferManager.verifyHeaderText(TransferStatus.done);
        });

        // Same check as e2e cancel-download.test.ts "should cancel multiple downloads through cancel button".
        test('cancels multiple downloads through the cancel button', async ({
            downloads,
            transferManager,
            fileBrowser,
            toolbar,
            cancelAllTransfersModal,
        }) => {
            downloads.behaviour = 'hang';

            await fileBrowser.selectItems(bigFile.name);
            await toolbar.click(ToolbarButtons.download);
            await toolbar.click(ToolbarButtons.download);

            await transferManager.cancelAllTransfers();
            await cancelAllTransfersModal.waitForOpened(5_000);
            await cancelAllTransfersModal.confirm();

            await transferManager.verifyTransferStatus(bigFile.name, TransferStatus.canceled);
            await transferManager.verifyHeaderText(TransferStatus.done);
        });
    });

    describe('Multiple failed transfers', () => {
        test.scoped({ volumeConfig: { smallFile: image, pdf } satisfies FakeVolumeConfig });

        // Same check as e2e cancel-download.test.ts "should retry multiple failed transfers through retry all button".
        test('retries multiple failed transfers through the retry all button', async ({
            downloads,
            myFilesPage,
            transferManager,
        }) => {
            // As the e2e test, which aborts the block requests.
            downloads.behaviour = 'fail';

            await myFilesPage.initiateDownload(image.name);
            await myFilesPage.initiateDownload(pdf.name);

            await transferManager.waitUntilAllTransfersCompleted(
                { ...imageTransfer, expectFailure: true },
                { ...pdfTransfer, expectFailure: true }
            );
            await transferManager.verifyHeaderText(TransferStatus.someFailed);

            downloads.behaviour = 'complete';

            await transferManager.retryFailedTransfers();
            await transferManager.waitUntilAllTransfersCompleted(imageTransfer, pdfTransfer);
            await transferManager.verifyTransferStatus(image.name, TransferStatus.downloaded);
            await transferManager.verifyTransferStatus(pdf.name, TransferStatus.downloaded);
            await transferManager.verifyHeaderText(TransferStatus.done);
        });
    });
});

describe('cancel and retry download', () => {
    describe('single file', () => {
        test.scoped({ volumeConfig: { bigFile } satisfies FakeVolumeConfig });

        // Same check as e2e cancel-retry-download.test.ts "should cancel a file download and retry it".
        test('cancels a file download and retries it', async ({ downloads, myFilesPage, transferManager }) => {
            downloads.behaviour = 'hang';

            await myFilesPage.initiateDownload(bigFile.name);
            await transferManager.waitUntilTransferRowInProgress(bigFile.name);
            await transferManager.clickTransferRowCancel(bigFile.name);

            await transferManager.verifyTransferStatus(bigFile.name, TransferStatus.canceled);
            await transferManager.verifyHeaderText(TransferStatus.done);

            downloads.behaviour = 'complete';
            await transferManager.clickTransferRowAction(bigFile.name, 'retry');

            await transferManager.waitUntilAllTransfersCompleted(transfer(bigFile.name, 150 * MB));
        });
    });

    describe('folder', () => {
        const folder = {
            name: 'folder',
            children: {
                bigFile: { name: 'bigFile.txt', content: { type: 'size', size: '100MB' } },
                smallFile: image,
                pdf,
            },
        } as const;
        test.scoped({ volumeConfig: { folder } satisfies FakeVolumeConfig });

        // Same check as e2e cancel-retry-download.test.ts "should cancel a folder download and retry it".
        test('cancels a folder download and retries it', async ({ downloads, myFilesPage, transferManager }) => {
            downloads.behaviour = 'hang';

            await myFilesPage.initiateDownload(folder.name);
            const zipName = `${folder.name}.zip`;
            await transferManager.waitUntilTransferRowInProgress(zipName);
            await transferManager.clickTransferRowCancel(zipName);

            await transferManager.verifyTransferStatus(zipName, TransferStatus.canceled);
            await transferManager.verifyHeaderText(TransferStatus.done);

            downloads.behaviour = 'complete';
            await transferManager.clickTransferRowAction(zipName, 'retry');

            await transferManager.waitUntilAllTransfersCompleted(transfer(zipName, 100 * MB));
        });
    });
});
