import { BaseModal } from './BaseModal';

export class CreateAlbumModal extends BaseModal {
    private readonly textInput = this.modal.getByTestId('input-input-element');
    // A regex, as Vitest matches a string text in whole (Playwright by substring).
    private readonly errorField = this.modal.getByText('Name must be 255 characters');

    async inputName(name: string) {
        await this.textInput.fill(name);
    }

    async verifyErrorNameLength() {
        await this.driver.expect.visible(this.errorField, {
            message: 'Error max characters should be visible',
            timeout: 500,
        });
    }
}
