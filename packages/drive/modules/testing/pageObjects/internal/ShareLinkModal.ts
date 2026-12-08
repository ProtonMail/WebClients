import { BaseModal } from './BaseModal';
import { EmptyModalsText } from './constants';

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

    async verifyEmptyList() {
        const placeholderImg = this.driver.actions.css(this.modal, 'img');
        const dialogHeader = this.modal.getByRole('heading');
        const infoText = this.driver.actions.css(this.modal, 'p');

        await this.driver.expect.visible(placeholderImg, { message: 'Placeholder icon should be visible' });
        await this.driver.expect.text(dialogHeader, EmptyModalsText.shareModalHeader, {
            message: 'Dialog header should contain expected text',
        });
        await this.driver.expect.text(infoText, EmptyModalsText.shareModalInfo, {
            message: 'Info text should contain expected text',
        });
    }
}
