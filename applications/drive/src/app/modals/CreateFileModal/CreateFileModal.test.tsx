import { createHappyDomPageDriver } from '@proton/drive/modules/testing/happyDomPageDriver';
import { CreateFileModal, EmptyFileUploadModal } from '@proton/drive/modules/testing/pageObjects';

import { openInMyFiles, waitForFileNames } from './CreateFileModal.setup';

const driver = createHappyDomPageDriver();
const createFileModal = new CreateFileModal(driver);
const emptyFileUploadModal = new EmptyFileUploadModal(driver);

const existing = { file: { name: 'existing.txt' } };

// Fills the name and creates the file. The new file is empty: the app asks before uploading it, as for any empty file.
const createFile = async (name: string) => {
    await createFileModal.fillName(name);
    await createFileModal.submit();
    await emptyFileUploadModal.confirm();
    await createFileModal.waitForClosed();
};

describe('CreateFileModal', () => {
    // Equivalence partition: a name without an extension gets .txt.
    it('creates a text file in the folder, adding .txt to a name without an extension', async () => {
        const volume = await openInMyFiles(driver, createFileModal, existing);

        await createFile('notes');

        expect(await waitForFileNames(volume, 'notes.txt')).toEqual(['existing.txt', 'notes.txt']);
    });

    // Equivalence partition: a name with an extension keeps it.
    it('keeps the extension of the name', async () => {
        const volume = await openInMyFiles(driver, createFileModal, existing);

        await createFile('README.md');

        expect(await waitForFileNames(volume, 'README.md')).toEqual(['existing.txt', 'README.md']);
    });

    // Boundary value: the spaces around the name are not part of it.
    it('trims the spaces around the name', async () => {
        const volume = await openInMyFiles(driver, createFileModal, existing);

        await createFile('  notes  ');

        expect(await waitForFileNames(volume, 'notes.txt')).toEqual(['existing.txt', 'notes.txt']);
    });

    // Error path, boundary value: an empty name, or only spaces, is required: nothing is created until it is fixed.
    it.each(['', '   '])('keeps the modal open for the name "%s", and creates nothing', async (name) => {
        const volume = await openInMyFiles(driver, createFileModal, existing);

        await createFileModal.fillName(name);
        await createFileModal.submit();
        // No error text shows: the field's native `required` stops the submit (clicking Create blurs the field,
        // which trims "   " to empty). This check alone passes at once; the proof is that the next name is the
        // only file created.
        await createFileModal.waitForOpened();

        await createFile('notes');
        expect(await waitForFileNames(volume, 'notes.txt')).toEqual(['existing.txt', 'notes.txt']);
    });

    // Error path: a name with a slash is rejected by the shared name rules (validateNodeName.test.ts has them all).
    it('shows the error when the name has a slash, and creates nothing until it is fixed', async () => {
        const volume = await openInMyFiles(driver, createFileModal, existing);

        await createFileModal.fillName('a/b');
        await createFileModal.submit();
        await createFileModal.verifyErrorText('Name must not contain slashes (/)');

        await createFile('a-b');
        expect(await waitForFileNames(volume, 'a-b.txt')).toEqual(['existing.txt', 'a-b.txt']);
    });
});
