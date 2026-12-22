import { FolderPickerModal } from './FolderPickerModal';
import type { PageDriver } from './driver';

/** The copy modal: the shared picker in folder mode, with "Copy here". */
export class CopyModal extends FolderPickerModal {
    constructor(driver: PageDriver) {
        super(driver, { submit: 'Copy here' });
    }

    /** Opens `destinationFolder` in My files, under `parentFolder` if given, and copies there. */
    async copyToFolder({
        parentFolder,
        destinationFolder,
    }: {
        parentFolder?: string | string[];
        destinationFolder: string;
    }) {
        let parents: string[] = [];
        if (Array.isArray(parentFolder)) {
            parents = parentFolder;
        } else if (parentFolder) {
            parents = [parentFolder];
        }

        await this.openPath('My files', [...parents, destinationFolder]);

        await this.driver.expect.enabled(this.confirmButton, true, {
            message: 'Copy here should be enabled',
        });
        await this.submit();
        await this.waitForClosed();
    }
}
