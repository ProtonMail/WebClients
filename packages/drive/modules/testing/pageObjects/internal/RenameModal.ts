import { BaseModal } from './BaseModal';
import type { PageDriver, PageLocator } from './driver';

export class RenameModal extends BaseModal {
    readonly name: PageLocator;
    readonly deviceName: PageLocator;
    readonly nameError: PageLocator;
    readonly deviceNameError: PageLocator;

    constructor(driver: PageDriver) {
        super(driver);
        this.name = this.modal.getByTestId('input-rename');
        this.deviceName = this.modal.getByTestId('input-input-element');
        this.nameError = this.modal.getByTestId('error-input-rename');
        this.deviceNameError = driver.actions.css(this.modal, '#id-80');
    }

    async fillName(newName: string) {
        await this.name.fill(newName);
    }

    async fillDeviceName(newName: string) {
        await this.deviceName.fill(newName);
    }

    async renameDevice(newName: string) {
        await this.waitForOpened();
        await this.fillDeviceName(newName);
        await this.submit();
        await this.waitForClosed();
    }

    async verifyName(expectedName: string) {
        await this.driver.expect.value(this.name, expectedName, { message: `Name should be ${expectedName}` });
    }

    async verifyDeviceName(expectedName: string) {
        await this.driver.expect.value(this.deviceName, expectedName, {
            message: `Device name should be ${expectedName}`,
        });
    }

    async verifyDeviceErrorText(expectedText: string) {
        await this.driver.expect.visible(this.driver.root.getByText(expectedText), {
            message: `Should show error message: ${expectedText}`,
        });
    }

    async verifyErrorText(expectedText: string) {
        await this.driver.expect.text(this.nameError, expectedText, {
            message: `Should show error message: ${expectedText}`,
        });
    }
}
