import { describe } from 'vitest';

import type { FakeVolumeConfig } from '@proton/drive/modules/testing';
import {
    type CancelFailedTransfersModal,
    type TransferManager,
    TransferStatus,
} from '@proton/drive/modules/testing/pageObjects';

import { driveTest as test } from '../../utils/tests/driveTest';

const MB = 1024 * 1024;

// Same data as tests/drive/features/transfe-manager/confirmations.test.ts: predefinedFiles.protonLogoImage of
// @tpe/quark-client and a big file.
const bigFile = { name: 'bigFile.txt', content: { type: 'size', size: '50MB' } } as const;
const secondFile = { name: 'image.jpg', mime: 'image/jpeg', content: { type: 'size', size: '15810B' } } as const;
const bigFileTransfer = { name: bigFile.name, size: 50 * MB };
const secondFileTransfer = { name: secondFile.name, size: 15810 };

// As the e2e `DiscardFailedTransfersErrors.header`.
const DISCARD_FAILED_TRANSFERS_HEADER = 'Stop transfers?';

/** As the e2e `afterEach`: closing the transfer manager with failed transfers asks first, and closing that modal keeps it. */
const verifyCloseConfirmation = async ({
    transferManager,
    cancelFailedTransfersModal,
}: {
    transferManager: TransferManager;
    cancelFailedTransfersModal: CancelFailedTransfersModal;
}) => {
    await transferManager.close();

    await cancelFailedTransfersModal.waitForOpened();
    await cancelFailedTransfersModal.verifyHeaderText(DISCARD_FAILED_TRANSFERS_HEADER);
    await cancelFailedTransfersModal.close();

    await transferManager.verifyTransferManagerVisible(true);
};

describe('Transfer manager should show confirmation modals', () => {
    describe('on download', () => {
        describe('two files', () => {
            test.scoped({ volumeConfig: { bigFile, secondFile } satisfies FakeVolumeConfig });

            // Same check as e2e confirmations.test.ts "Should show confirmation modal when canceling multiple failed downloads".
            test('asks before closing with multiple failed downloads', async ({
                downloads,
                myFilesPage,
                transferManager,
                cancelFailedTransfersModal,
            }) => {
                downloads.behaviour = 'fail';

                await myFilesPage.initiateDownload(secondFile.name);
                await myFilesPage.initiateDownload(bigFile.name);

                await transferManager.waitUntilAllTransfersCompleted(
                    { ...secondFileTransfer, expectFailure: true },
                    { ...bigFileTransfer, expectFailure: true }
                );

                await transferManager.verifyHeaderText(TransferStatus.someFailed);

                await verifyCloseConfirmation({ transferManager, cancelFailedTransfersModal });
            });
        });

        describe('one file', () => {
            test.scoped({ volumeConfig: { secondFile } satisfies FakeVolumeConfig });

            // Same check as e2e confirmations.test.ts "Should show confirmation modal when canceling failed download".
            test('asks before closing with a failed download', async ({
                downloads,
                myFilesPage,
                transferManager,
                cancelFailedTransfersModal,
            }) => {
                downloads.behaviour = 'fail';

                await myFilesPage.initiateDownload(secondFile.name);

                await transferManager.waitUntilAllTransfersCompleted({ ...secondFileTransfer, expectFailure: true });

                await transferManager.verifyHeaderText(TransferStatus.someFailed);

                await verifyCloseConfirmation({ transferManager, cancelFailedTransfersModal });
            });
        });
    });
});
