import { BaseModal } from './BaseModal';

export class ShareLinkModal extends BaseModal {
    async selectFile({ path = [], root = 'My files' }: { path?: string[]; root?: string } = {}) {
        await this.selectInDirectoryTree(path, { root });
    }

    async verifyItemExisting(itemName: string) {
        const item = this.getItemName(itemName);
        await this.driver.expect.visible(item, { message: `${itemName} should be present` });
    }

    async verifyItemNotExisting(itemName: string) {
        const item = this.getItemName(itemName);
        await this.driver.expect.hidden(item, { message: `${itemName} should be hidden` });
    }
}
