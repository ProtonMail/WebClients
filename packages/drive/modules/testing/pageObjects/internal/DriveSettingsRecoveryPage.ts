import type { PageDriver, PageLocator } from './driver';

export class DriveSettingsRecoveryPage {
    protected readonly driver: PageDriver;

    readonly backToApp: PageLocator;

    constructor(driver: PageDriver) {
        this.driver = driver;

        this.backToApp = driver.root.getByTestId('account:back-to-app');
    }

    async goBackToApp() {
        await this.backToApp.click();
    }
}
