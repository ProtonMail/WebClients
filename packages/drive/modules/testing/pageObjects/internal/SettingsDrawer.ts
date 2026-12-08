import type { PageDriver, PageLocator } from './driver';

export class SettingsDrawer {
    protected readonly driver: PageDriver;

    private readonly settingsButton: PageLocator;
    private readonly settingsDrawer: PageLocator;
    private readonly clearBrowserDataButton: PageLocator;
    private readonly clearDataButton: PageLocator;

    constructor(driver: PageDriver) {
        this.driver = driver;

        this.settingsButton = driver.root.getByTestId('settings-drawer-app-button:settings-icon');
        this.settingsDrawer = driver.actions.css(driver.root, '#drawer-app-proton-settings');
        this.clearBrowserDataButton = driver.root.getByRole('button', { name: /clear browser data/i });
        this.clearDataButton = driver.root.getByRole('button', { name: /clear data/i });
    }

    async open() {
        if (await this.driver.actions.isVisible(this.settingsDrawer)) {
            return;
        }
        await this.settingsButton.click();
    }

    async clearBrowserData() {
        await this.open();
        await this.clearBrowserDataButton.click();
        await this.clearDataButton.click();
    }
}
