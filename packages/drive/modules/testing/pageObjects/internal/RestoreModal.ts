import { BaseModal } from './BaseModal';
import type { PageDriver, PageLocator } from './driver';

export class RestoreModal extends BaseModal {
    private readonly restore: PageLocator;
    protected readonly restoreBannerButton: PageLocator;
    protected readonly restoreModalStartButton: PageLocator;

    constructor(driver: PageDriver) {
        super(driver);

        this.restore = driver.root.getByTestId('toolbar-restore');
        this.restoreBannerButton = driver.root.getByTestId('recovery-banner:start-recovery-button');
        this.restoreModalStartButton = driver.root.getByRole('button', { name: 'Start recovering' });
    }

    async restoreSelected() {
        await this.restore.click();
    }

    isRestoreBannerVisible() {
        return this.driver.actions.isVisible(this.restore);
    }

    async verifyRestoreBannerClosed() {
        await this.driver.expect.hidden(this.restore, { message: 'Restore banner should be hidden' });
        await this.driver.expect.hidden(this.restoreBannerButton, {
            message: 'Restore banner button should be hidden',
        });
    }
}
