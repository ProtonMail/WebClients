import { describe, expect } from 'vitest';

import type { FakeVolumeConfig } from '@proton/drive/modules/testing';
import { TransferStatus, type UploadFile, type UploadFolder } from '@proton/drive/modules/testing/pageObjects';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import { driveTest as test } from '../../utils/tests/driveTest';

// Same data as e2e RemoteFiles.scenario1.folder1, the folder of the conflictResolution user.
const folder1 = {
    folder1: {
        name: 'folder1',
        children: {
            folder3: { name: 'folder3', children: {} },
            folder4: { name: 'folder4', children: {} },
            bigFile: { name: '40mbfile' },
            brokenJpg: { name: 'broken.jpg', mime: 'image/jpeg' },
            confJson: { name: 'conf.json', mime: 'application/json' },
            exampleTxt: { name: 'example.txt', mime: 'text/plain' },
            imageJpg: { name: 'image.jpg', mime: 'image/jpeg' },
            imageNoThumbnail: { name: 'imageNoThumbnail.jpg', mime: 'image/jpeg' },
            indexHtml: { name: 'index.html', mime: 'text/html' },
            presentationPdf: { name: 'presentation.pdf', mime: 'application/pdf' },
        },
    },
} satisfies FakeVolumeConfig;

// As the e2e `createFile(name, { size: 100, useGeneratedPostfix: false })`: 100 bytes, "Hello world!" at the end.
const file = (name: string, size = 100): UploadFile => ({ name, content: 'Hello world!'.padStart(size, '\0') });

// The transfers to wait for, as the e2e `waitUntilAllTransfersCompleted` takes them.
const transfers = (...names: string[]) => names.map((name) => ({ name, size: 100 }));

describe('Upload - replace and Upload duplicate file', () => {
    test.scoped({ volumeConfig: folder1 });

    // As the e2e `beforeEach`.
    test.beforeEach(async ({ fileBrowser }) => {
        await fileBrowser.openItem('folder1');
        await fileBrowser.sortBy('Name', SORT_DIRECTION.ASC);
    });

    // Same check as e2e replace-upload-duplicate-file.test.ts "Replace should succeed with a single file".
    test('replaces a file', async ({ drive, myFilesPage, duplicateFileModal, transferManager, fileBrowser }) => {
        const example = file('example.txt');

        await myFilesPage.uploadItems([example], { waitForTransferCompletion: false });
        await duplicateFileModal.replaceDuplicate();

        await transferManager.waitUntilAllTransfersCompleted(...transfers(example.name));
        await fileBrowser.waitToFinishLoading();

        await fileBrowser.verifyItemsExist(example.name);
        expect((await drive.getNode('volume~folder1.exampleTxt')).activeRevision?.storageSize).toBe(100);
    });

    // Same check as e2e replace-upload-duplicate-file.test.ts "Replace should succeed with multiple files".
    test('replaces several files', async ({ drive, myFilesPage, duplicateFileModal, transferManager, fileBrowser }) => {
        const files = [file('broken.jpg'), file('index.html')];

        await myFilesPage.uploadItems(files, { waitForTransferCompletion: false });
        await duplicateFileModal.replaceDuplicate();

        await duplicateFileModal.replaceDuplicate({ waitForRequest: false });

        await transferManager.waitUntilAllTransfersCompleted(...transfers('broken.jpg', 'index.html'));
        await fileBrowser.waitToFinishLoading();

        await fileBrowser.verifyItemsExist('broken.jpg', 'index.html');
        expect((await drive.getNode('volume~folder1.brokenJpg')).activeRevision?.storageSize).toBe(100);
        expect((await drive.getNode('volume~folder1.indexHtml')).activeRevision?.storageSize).toBe(100);
    });

    // Same check as e2e replace-upload-duplicate-file.test.ts "Replace should succeed with multiple files and apply to all selected".
    test('replaces several files with one answer for all', async ({
        drive,
        myFilesPage,
        duplicateFileModal,
        transferManager,
        fileBrowser,
    }) => {
        const files = [file('conf.json'), file('image.jpg')];

        await myFilesPage.uploadItems(files, { waitForTransferCompletion: false });
        await duplicateFileModal.selectApplyToAll();

        await duplicateFileModal.replaceDuplicate({ applyAllSelected: true });

        await transferManager.waitUntilAllTransfersCompleted(...transfers('conf.json', 'image.jpg'));
        await fileBrowser.waitToFinishLoading();

        await fileBrowser.verifyItemsExist('conf.json', 'image.jpg');
        expect((await drive.getNode('volume~folder1.confJson')).activeRevision?.storageSize).toBe(100);
        expect((await drive.getNode('volume~folder1.imageJpg')).activeRevision?.storageSize).toBe(100);
    });

    // Same check as e2e replace-upload-duplicate-file.test.ts "Upload duplicate should succeed with a single file".
    // The e2e test counts the items of that name for the new one (`getItemDuplicateName`): one here.
    test('keeps both files, the new one with a number', async ({
        myFilesPage,
        duplicateFileModal,
        transferManager,
        fileBrowser,
    }) => {
        await myFilesPage.uploadItems([file('presentation.pdf')], { waitForTransferCompletion: false });
        await duplicateFileModal.uploadDuplicate();

        await transferManager.waitUntilAllTransfersCompleted(...transfers('presentation (1).pdf'));
        await fileBrowser.waitToFinishLoading();
        await fileBrowser.verifyItemsExist('presentation (1).pdf');
    });

    // Same check as e2e replace-upload-duplicate-file.test.ts "Upload duplicate should succeed with multiple files".
    test('keeps both files of several, the new ones with a number', async ({
        myFilesPage,
        duplicateFileModal,
        transferManager,
        fileBrowser,
    }) => {
        await myFilesPage.uploadItems([file('example.txt'), file('index.html')], { waitForTransferCompletion: false });
        await duplicateFileModal.uploadDuplicate();

        await duplicateFileModal.uploadDuplicate({ waitForRequest: false });

        await transferManager.waitUntilAllTransfersCompleted(...transfers('example (1).txt', 'index (1).html'));
        await fileBrowser.waitToFinishLoading();

        await fileBrowser.verifyItemsExist('example (1).txt', 'index (1).html');
    });

    // Same check as e2e replace-upload-duplicate-file.test.ts "Upload duplicate should succeed with multiple files and apply to all selected".
    test('keeps both files of several with one answer for all', async ({
        myFilesPage,
        duplicateFileModal,
        transferManager,
        fileBrowser,
    }) => {
        const [file1, file2] = ['imageNoThumbnail (1).jpg', '40mbfile (1)'];

        await myFilesPage.uploadItems([file('imageNoThumbnail.jpg'), file('40mbfile')], {
            waitForTransferCompletion: false,
        });
        await duplicateFileModal.selectApplyToAll();
        await duplicateFileModal.uploadDuplicate({ applyAllSelected: true });
        await duplicateFileModal.waitForClosed();

        await transferManager.waitForTransferNameChange(file1, 3_000);

        await transferManager.waitUntilAllTransfersCompleted(...transfers(file1, file2));
        await fileBrowser.waitToFinishLoading();

        await fileBrowser.verifyItemsExist(file1, file2);
    });
});

describe('Upload - skip duplicate file', () => {
    test.scoped({ volumeConfig: folder1 });

    // As the e2e `beforeEach`.
    test.beforeEach(async ({ fileBrowser }) => {
        await fileBrowser.openItem('folder1');
    });

    // Same check as e2e skip-duplicate-file.test.ts "should succeed with a single file".
    test('skips a file', async ({ myFilesPage, duplicateFileModal, transferManager, fileBrowser }) => {
        // As the e2e `createFile` default: 500 bytes.
        const conf = file('conf.json', 500);

        await myFilesPage.uploadItems([conf], { waitForTransferCompletion: false });
        await duplicateFileModal.skipDuplicate();

        await transferManager.verifyTransfersExist({ expectedFileNames: [conf.name] });
        await transferManager.verifyTransferStatus(conf.name, TransferStatus.skipped);

        await fileBrowser.verifyItemsExist(conf.name);
    });

    // Same check as e2e skip-duplicate-file.test.ts "should succeed with multiple files".
    test('skips several files', async ({ myFilesPage, duplicateFileModal, transferManager, fileBrowser }) => {
        const [file1, file2] = ['example.txt', 'index.html'];

        await myFilesPage.uploadItems([file(file1), file(file2)], { waitForTransferCompletion: false });
        await duplicateFileModal.skipDuplicate();
        await duplicateFileModal.skipDuplicate({ waitForRequest: false });

        await transferManager.verifyTransfersExist({ expectedFileNames: [file1, file2] });
        await transferManager.verifyTransferStatus(file1, TransferStatus.skipped);
        await transferManager.verifyTransferStatus(file2, TransferStatus.skipped);

        await fileBrowser.verifyItemsExist(file1, file2);
    });

    // Same check as e2e skip-duplicate-file.test.ts "Should succeed with multiple files and apply to all selected".
    test('skips several files with one answer for all', async ({
        myFilesPage,
        duplicateFileModal,
        transferManager,
        fileBrowser,
    }) => {
        const [file1, file2] = ['broken.jpg', 'presentation.pdf'];

        await myFilesPage.uploadItems([file(file1), file(file2)], { waitForTransferCompletion: false });
        await duplicateFileModal.selectApplyToAll();

        await duplicateFileModal.skipDuplicate({ applyAllSelected: true });

        await transferManager.verifyTransfersExist({ expectedFileNames: [file1, file2] });
        await transferManager.verifyTransferStatus(file1, TransferStatus.skipped);
        await transferManager.verifyTransferStatus(file2, TransferStatus.skipped);

        await fileBrowser.verifyItemsExist(file1, file2);
    });
});

describe('Upload duplicate folders', () => {
    // As the e2e folder: `file1.txt` and `file2.txt`, 500 bytes each.
    const fileNames = { file1: 'file1.txt', file2: 'file2.txt' };
    const originalFolder: UploadFolder = {
        name: 'test_directory',
        files: [file(fileNames.file1, 500), file(fileNames.file2, 500)],
    };
    // As the e2e `createFile('test1')`, 500 bytes.
    const newFiles = [file('test1', 500), file('test2', 500)];
    const transfersOf = (...files: UploadFile[]) => files.map(({ name, content }) => ({ name, size: content.length }));

    // As the e2e `beforeEach`: My files has the folder, uploaded first.
    test.beforeEach(async ({ myFilesPage, transferManager, fileBrowser }) => {
        await myFilesPage.uploadItems([originalFolder], { waitForTransferCompletion: false });

        await transferManager.waitUntilAllTransfersCompleted(...transfersOf(...originalFolder.files), {
            name: originalFolder.name,
            size: 10,
        });
        await fileBrowser.verifyItemsExist(originalFolder.name);
        await transferManager.close();
    });

    // Same check as e2e duplicate-folder.test.ts "Different files within - Replacing exiting folder merges the folders and it's content within".
    test('merges a replaced folder with its new files', async ({
        myFilesPage,
        fileBrowser,
        transferManager,
        duplicateFileModal,
    }) => {
        const folder: UploadFolder = { name: originalFolder.name, files: newFiles };

        await myFilesPage.uploadItems([folder], { waitForTransferCompletion: false });

        await duplicateFileModal.replaceDuplicate({ waitForRequest: false });
        await duplicateFileModal.waitForClosed();

        await transferManager.waitUntilAllTransfersCompleted(...transfersOf(...folder.files), {
            name: originalFolder.name,
            size: 10,
        });
        await fileBrowser.verifyItemsExist(originalFolder.name);
        await fileBrowser.openItem(originalFolder.name);
        await fileBrowser.verifyItemsExist(...folder.files.map(({ name }) => name), ...Object.values(fileNames));
    });

    // Same check as e2e duplicate-folder.test.ts "Keep both folders adds (N) to the name".
    // The e2e test counts the items of that name for the new one (`getItemDuplicateName`): one here.
    test('keeps both folders, the new one with a number', async ({
        myFilesPage,
        fileBrowser,
        transferManager,
        duplicateFileModal,
    }) => {
        const duplicateName = `${originalFolder.name} (1)`;

        await myFilesPage.uploadItems([originalFolder], { waitForTransferCompletion: false });

        await duplicateFileModal.uploadDuplicate({ waitForRequest: false });
        await duplicateFileModal.waitForClosed();

        await transferManager.waitUntilAllTransfersCompleted(
            { name: fileNames.file1, size: 500 },
            { name: fileNames.file2, size: 500 },
            { name: duplicateName, size: 10 }
        );

        await fileBrowser.verifyItemsExist(originalFolder.name, duplicateName);
    });
});
