import { BaseModal } from './BaseModal';
import { DiscardChangesModal } from './DiscardChangesModal';
import { StopSharingModal } from './StopSharingModal';
import { ShareModalText } from './constants';
import type { PageDriver, PageLocator } from './driver';

export class ShareModalSettings extends BaseModal {
    readonly header: PageLocator;
    readonly backButton: PageLocator;

    readonly passwordSection: PageLocator;
    readonly passwordToggle: PageLocator;
    readonly passwordInput: PageLocator;

    readonly expirationSection: PageLocator;
    readonly expirationToggle: PageLocator;
    readonly expirationInput: PageLocator;
    readonly expirationDatePicker: PageLocator;

    readonly deleteLinkSection: PageLocator;
    readonly deleteLinkButton: PageLocator;
    readonly deleteLinkText: PageLocator;

    readonly discardChangesModal: DiscardChangesModal;
    readonly stopSharingModal: StopSharingModal;

    constructor(driver: PageDriver) {
        super(driver);
        const { root } = driver;

        this.header = root.getByText(ShareModalText.publicLinkSettingsHeader);
        // The footer one: the header icon is also labelled "Back" but closes without asking.
        this.backButton = this.modal.getByText('Back', { exact: true });

        this.passwordSection = root.getByTestId('sharing-modal-settings-passwordSection');
        this.passwordToggle = this.passwordSection.getByTestId('toggle-switch');
        this.passwordInput = this.passwordSection.getByTestId('password-input');

        this.expirationSection = root.getByTestId('sharing-modal-settings-expirationSection');
        this.expirationToggle = this.expirationSection.getByTestId('toggle-switch');
        this.expirationInput = this.expirationSection.getByTestId('expiration-data-input');
        this.expirationDatePicker = driver.actions.has(
            root.getByRole('dialog'),
            root.getByRole('heading', { name: ShareModalText.expirationDatePickerHeading })
        );

        this.deleteLinkSection = this.modal.getByTestId('share-modal-settings-deleteShareSection');
        this.deleteLinkButton = this.deleteLinkSection.getByTestId('delete-share-button');
        this.deleteLinkText = this.deleteLinkSection.getByTestId('delete-share-text');

        this.discardChangesModal = new DiscardChangesModal(driver);
        this.stopSharingModal = new StopSharingModal(driver);
    }

    /** Goes back from the footer: with unsaved changes, asks to discard them first. */
    async back() {
        await this.backButton.click();
    }

    /** Discards the unsaved changes from the confirmation, which closes the settings. */
    async discardChanges() {
        await this.discardChangesModal.verifyHeaderText(ShareModalText.discardHeader);
        await this.discardChangesModal.submit();
        await this.verifyClosed();
    }

    async verifyClosed() {
        await this.driver.expect.attached(this.header, false, { message: 'Public link settings should be closed' });
    }

    async togglePassword({ enabled }: { enabled: boolean } = { enabled: true }) {
        await this.checkToggle(this.passwordToggle, { enabled });
    }

    async toggleExpiration({ enabled }: { enabled: boolean } = { enabled: true }) {
        await this.checkToggle(this.expirationToggle, { enabled });
    }

    async setPassword(password: string) {
        await this.verifySubmitButtonState({ enabled: false });
        await this.togglePassword();
        await this.passwordInput.fill(password);
    }

    async setExpirationDate(date: string) {
        await this.toggleExpiration();
        await this.expirationInput.fill(date);
        // Loose focus so the form is updated and submit button enabled.
        await this.driver.actions.press(this.expirationInput, 'Tab');
        // The picker is a dialog too: while it is still open, `this.modal` (the last dialog) resolves to it.
        await this.driver.expect.hidden(this.expirationDatePicker, {
            message: 'Expiration date picker should be closed',
        });
    }

    async verifyExpirationDate(expectedDate: string) {
        await this.driver.expect.value(this.expirationInput, expectedDate, {
            message: `Expiration date should be set to ${expectedDate}`,
        });
    }

    async verifyExpirationDateEnabled({ editable }: { editable: boolean }) {
        await this.driver.expect.editable(this.expirationInput, editable, {
            message: 'Expiration date should be enabled',
        });
    }

    async verifyExpirationToggle({ enabled }: { enabled: boolean }) {
        await this.verifyToggleEnabled(this.expirationToggle, { enabled });
    }

    async verifyExpirationInputNotVisible() {
        await this.driver.expect.hidden(this.expirationInput, { message: 'Expiration input should not be visible' });
    }

    async stopSharing() {
        await this.deleteLinkButton.click();
        await this.verifyHeaderText(ShareModalText.stopSharingHeader);
        await this.verifyDescriptionText(ShareModalText.stopSharingText);
        await this.submit();
        await this.waitToFinishLoading();
    }

    async getPassword() {
        if (!(await this.driver.actions.isEnabled(this.passwordInput))) {
            return;
        }
        return this.driver.actions.inputValue(this.passwordInput);
    }
}
