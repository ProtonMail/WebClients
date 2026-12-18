import type { PageDriver, PageLocator } from './driver';

export class EmptyTrashNotification {
    protected readonly driver: PageDriver;

    readonly emptyTrashButton: PageLocator;

    constructor(driver: PageDriver) {
        this.driver = driver;
        this.emptyTrashButton = driver.root.getByTestId('empty-trash');
    }

    async emptyTrash() {
        await this.emptyTrashButton.click();
    }

    async verifyEmptyTrashDisabled() {
        await this.driver.expect.enabled(this.emptyTrashButton, false, {
            message: 'Empty trash button should be disabled',
        });
    }

    async verifyEmptyTrashEnabled() {
        await this.driver.expect.enabled(this.emptyTrashButton, true, {
            message: 'Empty trash button should be enabled',
        });
    }

    async verifyEmptyTrashVisible() {
        await this.driver.expect.visible(this.emptyTrashButton, { message: 'Empty trash button should be visible' });
    }
}
