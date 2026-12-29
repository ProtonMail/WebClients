import { BaseModal } from './BaseModal';
import { ContextMenu, ContextMenuButtons } from './ContextMenu';
import { FileDetailsModal } from './FileDetailsModal';
import type { VersionsRetentionPeriod } from './constants';
import { getVersionHistoryTime } from './constants';
import type { PageDriver, PageLocator } from './driver';

export class RevisionsModal extends BaseModal {
    readonly getPreviousRevisionListItem: (time: string) => PageLocator = (time: string) =>
        this.driver.actions.has(this.categoryList.getByRole('listitem'), this.driver.root.getByText(time));

    readonly contextMenu: ContextMenu;
    readonly fileDetailsModal: FileDetailsModal;
    readonly upgradeButton: PageLocator;
    readonly upgradeBanner: PageLocator;
    readonly categoryList: PageLocator;
    readonly changeSettingsButton: PageLocator;
    readonly currentRevision: PageLocator;
    readonly previousRevisons: PageLocator;
    readonly deleteButton: PageLocator;
    readonly restoreButton: PageLocator;
    readonly cancelButton: PageLocator;

    constructor(driver: PageDriver) {
        super(driver);
        const { root, actions } = driver;
        this.contextMenu = new ContextMenu(driver);
        this.fileDetailsModal = new FileDetailsModal(driver);
        this.upgradeBanner = root.getByTestId('revisions-upgrade-banner');
        this.upgradeButton = this.upgradeBanner.getByRole('link');
        this.categoryList = root.getByTestId('previous-revisions');
        this.changeSettingsButton = actions.css(this.modalContent, '.justify-space-between').getByRole('link');
        this.currentRevision = root.getByTestId('current-revision');
        this.previousRevisons = root.getByTestId('previous-revisions');
        this.deleteButton = root.getByTestId('context-menu-revision-delete');
        this.restoreButton = root.getByTestId('context-menu-revision-restore');
        this.cancelButton = actions.css(root, 'button[type="reset"]');
    }

    async openVersionHistory() {
        await this.contextMenu.click(ContextMenuButtons.revisions);
        await this.hasMounted();
    }

    async hasMounted() {
        await this.waitForOpened();
        await this.waitToFinishLoading();
    }

    async closeVersionHistory() {
        await this.close();
        await this.waitForClosed();
    }

    async verifyUpgradeBanner() {
        await this.driver.expect.visible(this.upgradeBanner, { message: 'Upgrade banner should be visible' });
    }

    async verifyUpgradeButtonLink() {
        await this.driver.expect.text(this.upgradeButton, 'Upgrade', {
            message: 'Upgrade banner should contain `Upgrade` button',
        });
        await this.driver.expect.attribute(
            this.driver.actions.css(this.upgradeBanner, '.button'),
            'href',
            new RegExp('drive/upgrade'),
            { message: 'Button should contain href `drive/upgrade`' }
        );
    }

    async verifyRetentionSettings(expectedText: VersionsRetentionPeriod) {
        const period = getVersionHistoryTime(expectedText);
        const { css } = this.driver.actions;
        await this.driver.expect.text(css(css(this.modalContent, '.justify-space-between'), '.color-weak'), period, {
            message: `Retention settings should match ${expectedText}`,
        });
    }

    async verifyChangeSettingsButton() {
        await this.driver.expect.text(this.changeSettingsButton, 'Change', {
            message: 'Verify submit button should be visible',
        });
        await this.driver.expect.attribute(this.changeSettingsButton, 'href', new RegExp('drive/vision-history'), {
            message: 'Button should navigate to `drive/version-history`',
        });
    }

    async getPreviousRevisionTime() {
        const revisionTime = await this.driver.actions.textContent(this.previousRevisons.getByRole('time').nth(0));
        return revisionTime ?? '';
    }

    /** Verifies the number of previous versions listed below the current one, across all date categories. */
    async verifyPreviousRevisionsCount(count: number) {
        await this.driver.expect.visible(this.currentRevision, { message: 'Current version should be visible' });
        await this.driver.expect.count(this.previousRevisons.getByRole('listitem'), count, {
            message: `There should be ${count} previous version(s)`,
        });
    }

    async verifyDeletedRevision(time: string) {
        await this.driver.expect.count(this.getPreviousRevisionListItem(time), 0, {
            message: 'Revision should be deleted',
        });
    }

    /** Opens the details of the revision whose context menu is open, checks them, then closes them. */
    async verifyDetails(file: { name: string; size: number; uploadedBy: string }) {
        await this.contextMenu.click(ContextMenuButtons.details);

        await this.fileDetailsModal.verifyName(file.name);
        await this.fileDetailsModal.verifySize(`${file.size} bytes`);
        await this.fileDetailsModal.verifySignatureAlert({ uploadedBy: file.uploadedBy, type: 'file' });

        await this.fileDetailsModal.close();
    }

    async verifyContextMenuItems(...buttonNames: ContextMenuButtons[]) {
        for (const button of buttonNames) {
            await this.contextMenu.verifyButtonVisible(button);
        }
    }

    async openCurrentRevisionContextMenu() {
        await this.currentRevision.getByRole('button').click();
    }

    async closeRevisionContextMenu() {
        await this.currentRevision.click();
        await this.contextMenu.verifyButtonVisible(ContextMenuButtons.details, { visible: false });
    }

    async openPreviousRevisionContextMenu(time: string) {
        await this.getPreviousRevisionListItem(time).getByRole('button').click();
    }

    /** Restores the revision whose context menu is open, and confirms it. */
    async restoreSelectedRevision() {
        await this.restoreButton.click();
        await this.submit();
    }

    async verifyCurrentRevisionTime(time: string) {
        await this.driver.expect.text(this.currentRevision.getByRole('time'), time, {
            message: `Current version should be from ${time}`,
        });
    }

    async deleteRevision() {
        await this.deleteButton.click();
        await this.submit();
        await this.driver.expect.hidden(this.driver.root.getByText('Delete this versionCloseAre'), {
            message: 'Modal should be closed',
        });
    }
}
