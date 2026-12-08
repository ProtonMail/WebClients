import { BasePage } from './BasePage';
import type { Notifications } from './Notifications';
import { Sidebar } from './Sidebar';
import type { VersionsRetentionPeriod } from './constants';
import type { PageDriver, PageLocator } from './driver';

export class DriveSettingsVersionHistoryPage extends BasePage {
    readonly sidebarSection: Sidebar;

    readonly getVersionHistory: (period: VersionsRetentionPeriod) => PageLocator = (period: VersionsRetentionPeriod) =>
        this.driver.actions.css(this.driver.actions.css(this.driver.root, 'label').filter({ hasText: period }), 'span');

    readonly saveChangesButton: PageLocator;

    constructor(driver: PageDriver, notifications: Notifications) {
        super(driver, notifications);

        this.sidebarSection = new Sidebar(driver);

        this.saveChangesButton = driver.root.getByRole('button', { name: 'Save changes' });
    }

    async hasMounted() {
        await this.driver.expect.visible(this.sidebarSection.sidebar, {
            message: 'Sidebar should be visible',
        });
        await this.driver.expect.visible(this.saveChangesButton, { message: 'Save changes button should be visible' });
    }

    async setRetentionPeriod(period: VersionsRetentionPeriod) {
        await this.getVersionHistory(period).click();

        await this.driver.expect.enabled(this.saveChangesButton, true, {
            message: 'Save changes button should be enabled',
        });
        await this.saveChangesButton.click();
    }
}
