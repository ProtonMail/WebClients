import { BaseModal } from './BaseModal';

export class CopyModal extends BaseModal {
    private readonly copyButton = this.modal.getByRole('button', { name: 'Make a copy', exact: true });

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

        await this.selectInDirectoryTree([...parents, destinationFolder]);

        await this.driver.expect.enabled(this.copyButton, true, {
            message: 'Copy button should be enabled',
            timeout: 500,
        });

        await this.copyButton.click();

        await this.waitForClosed();
    }
}
