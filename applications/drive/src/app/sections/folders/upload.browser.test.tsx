import { describe } from 'vitest';

import type { FakeVolumeConfig } from '@proton/drive/modules/testing';
import {
    Section,
    TransferStatus,
    type UploadFile,
    type UploadFolder,
    type UsingComponent,
} from '@proton/drive/modules/testing/pageObjects';

import { driveTest as test } from '../../utils/tests/driveTest';

// As the e2e `createTextFile` and `createFile`: 500 bytes, "Hello world!" at the end. The e2e names get a random
// postfix, to be unique on the shared test account.
const textFile = (name: string): UploadFile => ({ name, content: 'Hello world!'.padStart(500, '\0') });

// As the e2e `createDirectory({ createFiles: 2 })`.
const folderWithTwoFiles: UploadFolder = {
    name: 'test_directory',
    files: [textFile('test_1.txt'), textFile('test_2.txt')],
};

// As the e2e folder with a subfolder: a folder of 3 files with `sub-folder` and its 2 files.
const subFolder: UploadFolder = { name: 'sub-folder', files: [textFile('test_4.txt'), textFile('test_5.txt')] };
const folderWithSubfolder: UploadFolder = {
    name: 'test_directory',
    files: [textFile('test_1.txt'), textFile('test_2.txt'), textFile('test_3.txt')],
    folders: [subFolder],
};

const names = (...items: { name: string }[]) => items.map(({ name }) => name);

describe('Upload', () => {
    // Same check as e2e upload-file.test.ts "multiple text files through the CTA button".
    test('uploads several files from the New button', async ({ myFilesPage, fileBrowser, transferManager }) => {
        const files = [textFile('textfile_1.txt'), textFile('textfile_2.txt'), textFile('textfile_3.txt')];

        await myFilesPage.uploadItems(files, { usingComponent: Section.CTA });

        await transferManager.verifyHeaderText(TransferStatus.done);
        await fileBrowser.verifyItemsExist(...names(...files));
    });

    // Same check as e2e upload-file.test.ts "upload a file from sidebar".
    test('uploads a file from the New button of the sidebar', async ({ myFilesPage, fileBrowser, transferManager }) => {
        const file = textFile('textfile.txt');

        await myFilesPage.uploadItems([file], { usingComponent: Section.CTA });

        await transferManager.verifyHeaderText(TransferStatus.done);
        await fileBrowser.verifyItemsExist(file.name);
    });

    // Same check as e2e upload-folder.test.ts "Upload a folder through ${section} menu".
    test.for<UsingComponent>([Section.CTA, Section.context, Section.toolbar])(
        'uploads a folder from the %s menu',
        async (section, { myFilesPage, fileBrowser }) => {
            await myFilesPage.uploadItems([folderWithTwoFiles], { usingComponent: section });

            await fileBrowser.verifyItemsExist(folderWithTwoFiles.name);
            await fileBrowser.openItem(folderWithTwoFiles.name);
            await fileBrowser.verifyItemsExist(...names(...folderWithTwoFiles.files));
        }
    );

    // Same check as e2e upload-folder.test.ts "Upload folder with subfolder".
    test('uploads a folder with its subfolder', async ({ myFilesPage, fileBrowser, transferManager }) => {
        const folder = folderWithSubfolder;

        await myFilesPage.uploadItems([folder], { waitForTransferCompletion: false });

        await transferManager.waitUntilAllTransfersCompleted(
            ...folder.files.map(({ name }) => ({ name, size: 500 })),
            ...subFolder.files.map(({ name }) => ({ name, size: 500 })),
            { name: folder.name, size: 10 },
            { name: subFolder.name, size: 10 }
        );

        await fileBrowser.verifyItemsExist(folder.name);
        await fileBrowser.openItem(folder.name);
        await fileBrowser.verifyItemsExist(...names(...folder.files), subFolder.name);

        await fileBrowser.openItem(subFolder.name);
        await fileBrowser.verifyItemsExist(...names(...subFolder.files));
    });
});

describe('Upload with storage full', () => {
    // One byte less than the 500-byte file: the backend refuses its draft.
    test.scoped({ availableSpace: 499 });

    // Error guessing: backend refusal 200002 (insufficient space) on upload. No e2e test covers it.
    test('fails the upload and offers more storage when the file does not fit', async ({
        myFilesPage,
        fileBrowser,
        transferManager,
    }) => {
        const file = textFile('too-big.txt');

        await myFilesPage.uploadItems([file], { waitForTransferCompletion: false });

        await transferManager.verifyUploadFailed(file.name, 'Storage quota exceeded');
        await transferManager.verifyStorageFullBanner();
        await fileBrowser.verifyItemsNotExist(file.name);
    });
});

describe('Upload by drag and drop', () => {
    // Same check as e2e drag-and-drop.test.ts "multiple text files".
    test('uploads several files dropped on the file list', async ({ myFilesPage, fileBrowser, transferManager }) => {
        const files = [textFile('textfile_1.txt'), textFile('textfile_2.txt'), textFile('textfile_3.txt')];

        await myFilesPage.uploadItems(files, { usingComponent: Section.dragAndDrop });

        await transferManager.verifyHeaderText(TransferStatus.done);
        await fileBrowser.verifyItemsExist(...names(...files));
    });

    // Same check as e2e drag-and-drop.test.ts "folder with subfolder".
    test('uploads a dropped folder with its subfolder', async ({ myFilesPage, fileBrowser, transferManager }) => {
        const folder = folderWithSubfolder;

        await myFilesPage.uploadItems([folder], {
            usingComponent: Section.dragAndDrop,
            waitForTransferCompletion: false,
        });

        await transferManager.waitUntilAllTransfersCompleted(
            ...folder.files.map(({ name }) => ({ name, size: 500 })),
            ...subFolder.files.map(({ name }) => ({ name, size: 500 })),
            { name: folder.name, size: 10 },
            { name: subFolder.name, size: 10 }
        );

        await fileBrowser.verifyItemsExist(folder.name);
        await fileBrowser.openItem(folder.name);
        await fileBrowser.verifyItemsExist(...names(...folder.files), subFolder.name);

        await fileBrowser.openItem(subFolder.name);
        await fileBrowser.verifyItemsExist(...names(...subFolder.files));
    });
});

// Same data as e2e computers-upload-folder.test.ts (RemoteFiles.computers.myDevice2).
const deviceConfig = {
    myDevice2: {
        type: 'mac',
        synced: true,
        name: 'MyDevice2',
        folders: { syncFolder2: { name: 'syncFolder2', children: {} } },
    },
} satisfies FakeVolumeConfig;

describe('Upload to a computer', () => {
    test.scoped({ url: '/devices', volumeConfig: deviceConfig });

    // As the e2e `beforeEach`.
    test.beforeEach(async ({ fileBrowser }) => {
        await fileBrowser.openSubfolder('MyDevice2', 'syncFolder2');
    });

    // Same check as e2e computers-upload-folder.test.ts "Upload a folder through ${section} menu".
    test.for<UsingComponent>([Section.toolbar, Section.CTA])(
        'uploads a folder into a synced folder from the %s menu',
        async (section, { computersPage, fileBrowser, transferManager }) => {
            const folder = folderWithTwoFiles;

            await computersPage.uploadItems([folder], { usingComponent: section, waitForTransferCompletion: false });
            await transferManager.waitUntilAllTransfersCompleted(
                ...folder.files.map(({ name }) => ({ name, size: 500 })),
                { name: folder.name, size: 10 }
            );
            await fileBrowser.verifyItemsExist(folder.name);
            await fileBrowser.openItem(folder.name);
            await fileBrowser.verifyItemsExist(...names(...folder.files));
        }
    );
});
