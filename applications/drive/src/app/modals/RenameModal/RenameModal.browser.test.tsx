import { describe, it } from 'vitest';

import { RenameModal } from '@proton/drive/modules/testing/pageObjects';
import { createVitestBrowserPageDriver } from '@proton/drive/modules/testing/vitestBrowserPageDriver';

import { file, openOnFile } from './RenameModal.setup';

const driver = createVitestBrowserPageDriver();
const renameModal = new RenameModal(driver);

describe('RenameModal', () => {
    // Browser: closing unmounts the modal, so it opens again on the file's name. In happy-dom it stays mounted with the
    // typed name.
    it('forgets a typed name once closed without renaming', async () => {
        await openOnFile(driver, renameModal, { file });

        await renameModal.fillName('draft.txt');
        await renameModal.close();
        await renameModal.waitForClosed();

        await driver.root.getByText('Open').click();
        await renameModal.waitForOpened();
        await renameModal.verifyName(file.name);
    });
});
