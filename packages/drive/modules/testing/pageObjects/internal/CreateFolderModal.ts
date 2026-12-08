import { BaseModal } from './BaseModal';
import type { PageDriver } from './driver';

export class CreateFolderModal extends BaseModal {
    readonly folderNameInput = this.modal.getByTestId('input-new-folder-name');
    readonly folderNameError = this.modal.getByTestId('error-input-new-folder-name');

    constructor(driver: PageDriver) {
        super(driver, { submit: 'Create' });
    }

    async fillNameInput(folderName: string) {
        await this.folderNameInput.fill(folderName);
    }

    async createFolder(folderName: string) {
        await this.folderNameInput.fill(folderName);
        await this.submit();
        await this.driver.expect.hidden(this.folderNameInput, { message: 'Modal should be closed' });
    }

    async verifyErrorText(expectedText: string) {
        await this.driver.expect.text(this.folderNameError, expectedText, {
            message: `Should show folder name error text ${expectedText}`,
        });
    }
}
