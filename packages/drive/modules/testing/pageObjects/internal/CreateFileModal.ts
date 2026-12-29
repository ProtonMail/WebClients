import { BaseModal } from './BaseModal';
import type { PageDriver } from './driver';

/** The modal of "Create new text file", in the toolbar and context menu of a folder (alpha only). */
export class CreateFileModal extends BaseModal {
    readonly fileNameInput = this.modal.getByRole('textbox', { name: 'File name' });

    constructor(driver: PageDriver) {
        super(driver, { submit: 'Create' });
    }

    async fillName(fileName: string) {
        await this.fileNameInput.fill(fileName);
    }

    async verifyErrorText(expectedText: string) {
        await this.driver.expect.visible(this.modal.getByText(expectedText), {
            message: `Should show file name error text ${expectedText}`,
        });
    }
}
