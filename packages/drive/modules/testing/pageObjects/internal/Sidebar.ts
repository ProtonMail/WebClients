import { FileBrowser } from './FileBrowser';
import { EasySwitchText, WAIT_FOR_EVENT_LOOP, WAIT_FOR_LOAD } from './constants';
import type { PageDriver, PageLocator } from './driver';

export class Sidebar {
    protected readonly driver: PageDriver;

    readonly fileBrowser: FileBrowser;

    /** `section`: one of the e2e `SectionPages`. */
    private readonly clickSection: (section: string) => PageLocator = (section: string) =>
        this.mainSections.getByText(section, { exact: true });

    // can also be a device
    private readonly expandSectionButton: (sectionName: string) => PageLocator = (sectionName: string) =>
        this.driver.actions
            .has(this.mainSections, this.driver.root.getByText(sectionName, { exact: true }))
            .getByRole('button', { expanded: false });

    private readonly expandFolderButton: (folderName: string) => PageLocator = (folderName: string) =>
        this.driver.actions
            .has(this.subFolders, this.driver.root.getByText(folderName, { exact: true }))
            .getByRole('button', { expanded: false });

    // TODO find a better way to get expanded folders either through data-testid's or style margin-left
    private readonly getAllExpandedFolders: () => PageLocator = () =>
        this.driver.actions.css(
            this.driver.actions.and(
                this.subFolders,
                this.driver.actions.css(this.driver.root, '//*[@style="margin-left: 0.625rem;"]')
            ),
            'span.inline-flex'
        );

    readonly sidebar: PageLocator;
    private readonly mainButton: PageLocator;
    readonly uploadFileButton: PageLocator;
    readonly uploadFolderButton: PageLocator;
    readonly createNewFolderButton: PageLocator;
    readonly createSheetButton: PageLocator;
    readonly createDocumentButton: PageLocator;
    private readonly mainSections: PageLocator;
    readonly releaseNotesButton: PageLocator;
    readonly invitationsCount: PageLocator;
    private readonly importFromGoogleButton: PageLocator;

    private readonly subFolders: PageLocator;
    readonly usedStorage: PageLocator;

    constructor(driver: PageDriver) {
        this.driver = driver;
        const { root } = driver;

        this.fileBrowser = new FileBrowser(driver);

        this.sidebar = root.getByRole('navigation', { name: 'Main' });
        this.mainButton = root.getByRole('button', { name: 'New', exact: true });
        this.uploadFileButton = root.getByTestId('dropdown-upload-file');
        this.uploadFolderButton = root.getByTestId('dropdown-upload-folder');
        this.createNewFolderButton = root.getByTestId('dropdown-new-folder');
        this.createDocumentButton = root.getByTestId('dropdown-create-document');
        this.createSheetButton = root.getByTestId('dropdown-create-sheet');
        this.releaseNotesButton = root.getByTestId('app-infos:release-notes');
        this.invitationsCount = root.getByTestId('drive-navigation-link:invitations-count');
        this.importFromGoogleButton = this.sidebar.getByRole('button', {
            name: EasySwitchText.sidebarEntry,
            exact: true,
        });

        this.mainSections = this.sidebar.getByTestId('sidebar-main-sections');
        this.subFolders = this.sidebar.getByTestId('sidebar-sub-folders');
        this.usedStorage = root.getByTestId('app-used-space');
    }

    async open(section: string) {
        await this.clickSection(section).click();
    }

    async expandSection(section: string) {
        await this.expandSectionButton(section).click();
    }

    async expandFolder(folderName: string) {
        await this.expandFolderButton(folderName).click();
    }

    private getSidebarFolderOrDevice(name: string) {
        return this.driver.actions.or(
            this.sidebar.getByTestId('sidebar-sub-folders').getByText(name, { exact: true }),
            this.sidebar.getByTestId('sidebar-main-sections').getByText(name, { exact: true })
        );
    }

    async selectFolder(folderName: string) {
        await this.getSidebarFolderOrDevice(folderName).click();
    }

    async doubleClickFolder(folderName: string) {
        await this.driver.actions.doubleClick(this.getSidebarFolderOrDevice(folderName));
    }

    async verifyFolderData(folderData: string[]) {
        // Retried: the rows can still be rendering after the loaders are gone.
        await this.driver.expect.count(this.fileBrowser.allItems, folderData.length, {
            message: `Should have ${folderData.length} folders`,
        });
        const folderNames = await this.fileBrowser.getAllItemsName();

        const missing = folderNames.filter((name) => !folderData.includes(name));
        if (missing.length > 0) {
            throw new Error(`Unexpected folders: ${missing.join(', ')}`);
        }
    }

    /**
     * Waits for the folders to show up in the sidebar tree. They can be
     * created elsewhere and only show up once the Drive events are polled.
     */
    async verifyFoldersVisible(...folderNames: string[]) {
        for (const folderName of folderNames) {
            await this.driver.expect.visible(this.getSidebarFolderOrDevice(folderName), {
                message: `Folder "${folderName}" should be visible in the sidebar`,
                timeout: WAIT_FOR_EVENT_LOOP,
            });
        }
    }

    async verifyExpandedFolder(folderName: string[]) {
        const items = this.getAllExpandedFolders();
        const message = `Expanded folders should match what we expect`;
        // As Playwright's `toHaveText(array)`.
        await this.driver.expect.count(items, folderName.length, { message });
        for (const [index, name] of folderName.entries()) {
            await this.driver.expect.text(items.nth(index), name, { message });
        }
    }

    /** The entry is only shown once the user's importers, entitlements and My files listing have loaded. */
    async verifyGoogleDriveImportShown() {
        await this.driver.expect.visible(this.importFromGoogleButton, {
            message: 'Import from Google entry should be in the sidebar',
            timeout: WAIT_FOR_LOAD,
        });
    }

    async openGoogleDriveImport() {
        await this.importFromGoogleButton.click();
    }

    async openReleaseNotes() {
        await this.releaseNotesButton.click();
    }

    async clickMainButton() {
        await this.mainButton.click();
    }

    async verifyMainButtonDisabled() {
        await this.driver.expect.enabled(this.mainButton, false, { message: 'Main CTA button should be disabled' });
    }

    async verifyActionMenuText() {
        await this.driver.expect.text(this.mainButton, 'New', { message: 'Main CTA button should have "New" text' });
        await this.clickMainButton();
        await this.driver.expect.text(this.uploadFileButton, 'Upload file', {
            message: 'Upload file button should be present',
        });
        await this.driver.expect.text(this.uploadFolderButton, 'Upload folder', {
            message: 'Upload folder button should be present',
        });
        await this.driver.expect.text(this.createNewFolderButton, 'New folder', {
            message: 'New folder button should be present',
        });
        await this.driver.expect.text(this.createDocumentButton, 'New document', {
            message: 'New document button should be present',
        });
        await this.driver.expect.text(this.createSheetButton, 'New spreadsheet', {
            message: 'New sheet button should be present',
        });
    }

    async verifyInvitationsCount() {
        const names = await this.fileBrowser.getPendingInvitesName();
        await this.driver.expect.text(this.invitationsCount, names.length.toString(), {
            message: 'Invitations count should be correct in sidebar in Shared with me',
        });
    }

    async waitForStorageUpdate() {
        await this.driver.expect.text(this.usedStorage, '0 bytes', {
            message: 'Storage should be upgraded to 0 bytes',
            timeout: WAIT_FOR_EVENT_LOOP,
        });
    }

    async waitForStorageBonus() {
        const accountStorage = this.driver.root.getByRole('link', { name: '5.00 GB' });
        await this.driver.expect.visible(accountStorage, {
            message: 'Bonus storage should be upgraded to 5 GB',
            timeout: WAIT_FOR_EVENT_LOOP,
        });
    }
}
