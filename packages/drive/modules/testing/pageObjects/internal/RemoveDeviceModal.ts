import { BaseModal } from './BaseModal';
import { getRemoveDeviceText } from './constants';
import type { PageDriver, PageLocator } from './driver';

export class RemoveDeviceModal extends BaseModal {
    readonly inputField: PageLocator;
    readonly errorField: PageLocator;

    constructor(driver: PageDriver) {
        super(driver);

        this.inputField = this.modal.getByPlaceholder('Enter device name');
        this.errorField = driver.actions.css(this.modalContent, '.items-start');
    }

    async enterDeviceName(deviceName: string) {
        await this.inputField.fill(deviceName);
    }

    async verifyErrorMessage(errorMessage: string) {
        await this.driver.expect.text(this.errorField, errorMessage, {
            message: `Should show error message: ${errorMessage}`,
        });
    }

    async verifyDeviceDescription(deviceName: string) {
        await this.verifyDescriptionText(getRemoveDeviceText(deviceName));
    }
}
