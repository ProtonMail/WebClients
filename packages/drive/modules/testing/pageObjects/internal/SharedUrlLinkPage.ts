import { BasePage } from './BasePage';
import { ContextMenuButtons } from './ContextMenu';
import { DocsDownloadModal } from './DocsDownloadModal';
import type { Notifications } from './Notifications';
import { PermanentlyDeleteModal } from './PermanentlyDeleteModal';
import { PreviewPage } from './PreviewPage';
import { SubmitReportModal } from './SubmitReportModal';
import { type EmptyPageTextInfo, PUBLIC_LINK_LOAD, SharedUrlLoadState, WAIT_FOR_LOAD } from './constants';
import type { PageDriver, PageLocator } from './driver';

export enum SpotlightStatus {
    visible = 'visible',
    hidden = 'hidden',
}

export enum SaveInDriveButtonStatus {
    default = 'default',
    loading = 'loading',
    bookmarked = 'bookmarked',
}

const SAVE_IN_DRIVE_TIMEOUT = 10000; // 10 seconds, due to env slowness

export class SharedUrlLinkPage extends BasePage {
    readonly docsDownloadModal: DocsDownloadModal;
    readonly previewPage: PreviewPage;
    readonly submitReportModal: SubmitReportModal;
    readonly permanentlyDeleteModal: PermanentlyDeleteModal;

    readonly initialLoader: PageLocator;
    readonly passwordField: PageLocator;
    readonly continuePasswordButton: PageLocator;
    readonly downloadMainButton: PageLocator;
    readonly downloadDropdownButton: PageLocator;
    readonly downloadScanButton: PageLocator;
    readonly totalFolderSize: PageLocator;
    readonly abuseButton: PageLocator;
    readonly upsellFloatingModal: PageLocator;

    readonly logoButton: PageLocator;
    readonly goToDriveButton: PageLocator;

    readonly signInForm: PageLocator;
    readonly signInFormCloseButton: PageLocator;
    readonly signInFormInputField: PageLocator;
    readonly signInFormSubmitButton: PageLocator;

    readonly saveInDriveButton: PageLocator;
    readonly createDropdownButton: PageLocator;
    readonly createFolderDropdownButton: PageLocator;

    readonly savedInDriveSpotlight: PageLocator;

    constructor(driver: PageDriver, notifications: Notifications, submitReportModal?: SubmitReportModal) {
        super(driver, notifications);
        const { root, actions } = driver;

        this.docsDownloadModal = new DocsDownloadModal(driver);
        this.previewPage = new PreviewPage(driver, notifications);
        this.submitReportModal = submitReportModal ?? new SubmitReportModal(driver);
        this.permanentlyDeleteModal = new PermanentlyDeleteModal(driver);

        this.initialLoader = root.getByText('Decrypting');
        this.passwordField = actions.css(root, '#password');
        this.continuePasswordButton = root.getByRole('button', { name: 'Continue' });
        this.downloadMainButton = root.getByTestId('download-button');
        this.downloadDropdownButton = root.getByTestId('dropdown-download-button');
        this.downloadScanButton = root.getByTestId('scan-download-button');
        this.totalFolderSize = actions.css(root, '.shared-folder-header-share-size');
        this.abuseButton = root.getByTestId('report-abuse-button');
        this.upsellFloatingModal = root.getByTestId('upsell-floating-modal');
        this.saveInDriveButton = root.getByTestId('save-in-drive-button');
        this.createDropdownButton = root.getByTestId('toolbar-upload-create');
        this.createFolderDropdownButton = actions
            .css(root, '.dropdown-item')
            .getByRole('button', { name: 'New folder', exact: true });
        this.savedInDriveSpotlight = root.getByTestId('spotlight-inner');

        this.logoButton = actions.css(root, 'header .logo-container a');
        this.goToDriveButton = root.getByText('Go to Drive');

        this.signInForm = actions.or(
            root.getByTestId('download-page-sign-in'),
            actions.css(root, 'form').filter({ hasText: 'Sign in' })
        );
        this.signInFormCloseButton = this.signInForm.getByTestId('modal:close');
        this.signInFormInputField = actions.css(this.signInForm, '#public-share-signup-modal-email');
        this.signInFormSubmitButton = this.signInForm.getByRole('button', { name: 'Continue' });

        this.emptyListPlaceholder = actions.css(root, '.ui-standard');
    }

    override async verifyEmptyList({ headerText, infoText, buttonText }: EmptyPageTextInfo, locator?: PageLocator) {
        locator = this.emptyListPlaceholder;

        await super.verifyEmptyList({ headerText, infoText }, locator);

        if (buttonText) {
            const buttonElementText = this.driver.actions.css(this.emptyListPlaceholder, '.button');
            await this.driver.expect.text(buttonElementText, buttonText, {
                message: `Button should contain ${buttonText}`,
            });
        }
    }

    async hasMounted(
        { expectedState }: { expectedState: SharedUrlLoadState } = {
            expectedState: SharedUrlLoadState.share,
        }
    ) {
        const { actions, expect } = this.driver;
        switch (expectedState) {
            case SharedUrlLoadState.missing:
                await expect.visible(actions.css(this.emptyListPlaceholder, '.button'), {
                    message: `Empty list placeholder button should be visible`,
                    timeout: PUBLIC_LINK_LOAD,
                });
                break;
            case SharedUrlLoadState.password:
                await expect.visible(actions.css(this.driver.root, '#password'), {
                    message: 'Password field should be visible',
                    timeout: PUBLIC_LINK_LOAD,
                });
                break;
            case SharedUrlLoadState.share:
                await expect.visible(this.downloadDropdownButton, {
                    message: 'Main download button should be visible',
                    timeout: PUBLIC_LINK_LOAD,
                });
                await this.fileBrowser.waitToFinishLoading();
                // close spotlight if visible
                await this.dismissSpotlight();
                break;
        }
    }

    async verifyFileBrowserIsLoaded() {
        const fileBrowser = this.driver.root.getByTestId('drive-explorer');
        await this.driver.expect.visible(fileBrowser, {
            message: 'File browser should be visible',
            timeout: WAIT_FOR_LOAD,
        });
    }

    // The file name is a text (`MiddleEllipsis` has no `aria-label`), or a label elsewhere on the page.
    private getFileName(fileName: string) {
        const { root, actions } = this.driver;
        return actions.or(root.getByText(fileName, { exact: true }), actions.getByLabel(root, fileName)).first();
    }

    async verifySinglePreviewName(fileName: string) {
        await this.driver.expect.visible(this.getFileName(fileName));
    }

    async verifyFileIsLoaded(fileName: string) {
        await this.driver.expect.visible(this.getFileName(fileName), {
            message: `File "${fileName}" should be visible`,
            timeout: PUBLIC_LINK_LOAD,
        });
    }

    async verifyFileNotLoaded(fileName: string) {
        await this.driver.expect.hidden(this.getFileName(fileName), {
            message: `File "${fileName}" should not be visible`,
        });
    }

    async verifyPasswordRequested() {
        await this.driver.expect.visible(
            this.driver.root.getByRole('heading', { name: 'This link is password protected' }),
            {
                message: 'Password protected heading should be visible',
            }
        );
    }

    async verifyFolderIsLoaded(folderName: string) {
        await this.driver.expect.visible(this.fileBrowser.breadcrumbs.filter({ hasText: folderName }), {
            message: 'Should be inside folder',
        });
        await this.driver.expect.visible(this.fileBrowser.breadcrumbs, { message: 'Should show breadcrumbs' });
        await this.verifyFileBrowserIsLoaded();
    }

    async verifyBackToHomeButton() {
        await this.driver.expect.attribute(
            this.driver.actions.css(this.emptyListPlaceholder, '.button'),
            'href',
            new RegExp('/drive'),
            { message: 'Back to home button should have correct href' }
        );
    }

    async enterPassword(password: string) {
        await this.passwordField.fill(password);
        await this.continuePasswordButton.click();
        await this.fileBrowser.waitToFinishLoading();
    }

    async verifyBreadcrumbsTexts(...breadcrumbs: string[]) {
        await this.fileBrowser.verifyBreadcrumbTexts(...breadcrumbs);
    }

    async openItems(...itemNames: string[]) {
        for (const item of itemNames) {
            const itemRow = await this.fileBrowser.getItem(item);
            // doesn't work with the fileBrowser double click item
            // need to select the item to be able to. open, similar to how we
            // handle it in the private app
            await this.fileBrowser.selectItems(item);
            await this.driver.actions.forceDoubleClick(itemRow.getByTestId('column-name'));
        }
    }

    async verifyStackedBreadcrumbsTexts(...breadcrumbs: string[]) {
        const stacked = await this.fileBrowser.getBreadcrumbStackedTexts();
        if (JSON.stringify(stacked) !== JSON.stringify(breadcrumbs)) {
            throw new Error(
                `Stacked breadcrumbs should match: expected ${JSON.stringify(breadcrumbs)}, got ${JSON.stringify(stacked)}`
            );
        }
    }

    async clickLogoButton() {
        await this.logoButton.click();
    }

    async downloadAll() {
        await this.downloadDropdownButton.click();
        await this.downloadMainButton.click();
    }

    async downloadScanAll() {
        await this.downloadDropdownButton.click();
        await this.downloadScanButton.click();
    }

    async downloadSpecificFile(fileName: string, { withScanning = false }: { withScanning?: boolean } = {}) {
        await this.fileBrowser.openContextMenu(fileName);
        await this.contextMenu.click(withScanning ? ContextMenuButtons.downloadScan : ContextMenuButtons.download);
    }

    async verifyAbuseButtonIsVisible() {
        await this.driver.expect.visible(this.abuseButton, { message: 'Abuse button should be visible' });
    }

    async verifySaveInDriveStatus(status: SaveInDriveButtonStatus) {
        switch (status) {
            case SaveInDriveButtonStatus.bookmarked:
                await this.driver.expect.text(this.saveInDriveButton, 'Open in Drive', {
                    message: 'Open in drive button should be visible',
                    timeout: SAVE_IN_DRIVE_TIMEOUT,
                });
                break;
            case SaveInDriveButtonStatus.loading:
                await this.driver.expect.text(this.saveInDriveButton, 'Saving...Loading', {
                    message: 'Saving in progress should be present',
                });
                break;
            default:
                await this.driver.expect.text(this.saveInDriveButton, 'Save for later', {
                    message: 'Save for later should be present',
                });
                break;
        }
    }

    async saveInDrive(spotlightStatus: SpotlightStatus = SpotlightStatus.visible) {
        await this.verifySaveInDriveStatus(SaveInDriveButtonStatus.default);
        await this.saveInDriveButton.click();
        // sometimes it can be supper fast to save so it doesn't get the loading button text at all
        await this.verifySaveInDriveStatus(SaveInDriveButtonStatus.loading).catch(async () => {
            await this.verifySaveInDriveStatus(SaveInDriveButtonStatus.bookmarked);
        });
        await this.verifySavedInDriveSpotlight(spotlightStatus);
    }

    async verifySavedInDriveSpotlight(status: SpotlightStatus) {
        const visible = status === SpotlightStatus.visible;
        const message = `Save in drive spotlight should ${visible ? '' : 'not'} be visible`;
        if (visible) {
            await this.driver.expect.visible(this.savedInDriveSpotlight, { message });
        } else {
            await this.driver.expect.hidden(this.savedInDriveSpotlight, { message });
        }
    }

    async verifyPartialUI() {
        const { expect } = this.driver;
        await expect.hidden(this.logoButton, { message: 'The logo button should be hidden' });
        await expect.hidden(this.saveInDriveButton, { message: 'Save to drive button should be hidden' });
        await expect.hidden(this.goToDriveButton, { message: 'Go to drive button should be hidden' });
    }

    async signinFromModal(email: string) {
        await this.driver.expect.visible(this.signInForm, { message: 'Sign in form should be visible' });
        await this.signInFormInputField.fill(email);
        await this.signInFormSubmitButton.click();
    }

    override async createFolder(folderName: string) {
        await this.createDropdownButton.click();
        const dropdown = this.driver.root.getByTestId('upload-create-dropdown');
        await this.driver.expect.visible(dropdown);
        await this.createFolderDropdownButton.click();
        await this.createFolderModal.createFolder(folderName);
    }
}
