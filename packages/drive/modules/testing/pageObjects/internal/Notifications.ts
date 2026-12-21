import { NOTIFICATION_TIMEOUT } from './constants';
import type { PageDriver, PageLocator } from './driver';

export class Notifications {
    protected readonly driver: PageDriver;

    readonly notification: PageLocator;
    readonly successNotification: PageLocator;
    readonly errorNotification: PageLocator;
    readonly undoAction: PageLocator;
    readonly closeNotificationButton: PageLocator;

    /** The notification texts a test expects: the allowed ones and those it verified. Any other one is unexpected. */
    readonly expectedNotifications: string[] = ['A volume is already active'];

    constructor(driver: PageDriver) {
        this.driver = driver;

        this.notification = driver.actions.css(driver.root, '.notification .notification__content');
        this.successNotification = driver.actions.css(driver.root, '.notification--success');
        this.errorNotification = driver.actions.css(driver.root, '.notification--error');
        this.undoAction = driver.root.getByTestId('notification:undo-button').first();
        this.closeNotificationButton = driver.root.getByTestId('notification:close-button');
    }

    /** Closes the notifications one at a time, including those that show up meanwhile. */
    async waitForNoNotification() {
        while ((await this.driver.actions.count(this.notification)) > 0) {
            const count = await this.driver.actions.count(this.notification);
            await this.closeNotificationButton.first().click();
            await this.driver.expect.count(this.notification, count - 1, {
                message: 'Notification should be closed',
                timeout: 10 * 1000,
            });
        }
    }

    async clickUndo() {
        await this.undoAction.click();
    }

    async verifySuccessText(expectedText: string) {
        await this.verifyNotification(expectedText, this.successNotification);
    }

    async verifyErrorText(expectedText: string) {
        await this.verifyNotification(expectedText, this.errorNotification);
    }

    async verifyText(expectedText: string, timeout?: number) {
        await this.verifyNotification(expectedText, this.notification, timeout);
    }

    private async verifyNotification(
        expectedText: string,
        notificationLocator: PageLocator,
        timeout = NOTIFICATION_TIMEOUT
    ) {
        this.expectedNotifications.push(expectedText);
        await this.driver.expect.visible(notificationLocator.getByText(expectedText), {
            message: `Notification should be visible`,
            timeout,
        });
    }
}
