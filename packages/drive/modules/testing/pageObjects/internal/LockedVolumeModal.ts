import { BaseModal } from './BaseModal';
import { VolumeAlert } from './constants';
import type { PageDriver, PageLocator } from './driver';

export class LockedVolumeModal extends BaseModal {
    readonly getRadioButton: (button: VolumeAlert) => PageLocator = (button: VolumeAlert) =>
        this.driver.actions.css(this.driver.root, 'label').filter({ hasText: button });

    private readonly unlockBannerButton: PageLocator;
    protected readonly overlayModalContinue: PageLocator;
    protected readonly deleteVolumeCheckbox: PageLocator;

    constructor(driver: PageDriver) {
        super(driver);

        this.unlockBannerButton = driver.root.getByTestId('recovery-banner:key-reactivation-button');
        this.overlayModalContinue = driver.root.getByRole('link', { name: 'Continue' });
        this.deleteVolumeCheckbox = driver.root.getByRole('checkbox', { name: VolumeAlert.deleteVolumeCheckbox });
    }

    async verifyModalTexts(...expectedText: string[]) {
        for (const text of expectedText) {
            await this.driver.expect.visible(this.driver.root.getByText(text), {
                message: `Locked volume text should match ${text}`,
            });
        }
    }

    async verifyRecoveryModalImage() {
        const modalImage = this.modal.getByRole('img');

        await this.driver.expect.visible(modalImage, { message: 'Modal image should be visible' });
        await this.driver.expect.attribute(modalImage, 'src', /svg/, { message: 'Modal image should have an icon' });
    }

    async openUnlockModalFromBanner() {
        await this.unlockBannerButton.click();
        await this.waitForOpened();
    }

    async selectOption(option: VolumeAlert) {
        await this.getRadioButton(option).click();
    }

    async unlockDrive() {
        await this.selectOption(VolumeAlert.radioButtonUnlock);
        await this.submit();
        await this.waitForOpened();
    }

    // opens up another modal above the current one
    async deleteVolume() {
        await this.selectOption(VolumeAlert.radioButtonDelete);
        await this.submit();
    }

    async verifyVolumeLockedBannerClosed() {
        await this.driver.expect.hidden(this.unlockBannerButton, { message: 'The unlock banner should be gone' });
        await this.driver.expect.hidden(this.volumeLockedBanner, {
            message: 'The volume locked banner should be gone',
        });
    }
}
