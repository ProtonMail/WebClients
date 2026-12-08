import type { PageDriver, PageLocator } from './driver';

export enum ContextMenuButtons {
    details = 'details',
    preview = 'preview',
    shareLink = 'share-link',
    sheet = 'new-sheet',
    shareFileSelection = 'share-file-selection',
    stopShare = 'stop-sharing',
    download = 'download',
    moveToFolder = 'move',
    rename = 'rename',
    moveToTrash = 'trash',
    newFolder = 'new-folder',
    newDocument = 'new-document',
    copyLink = 'copy-link',
    uploadFile = 'upload-file',
    uploadFolder = 'upload-folder',
    revisions = 'revisions',
    revisionsRestore = 'revision-restore',
    revisionsDelete = 'revision-delete',
    remove = 'remove', // used for devices
    openInDocs = 'open-document',
    openBookmark = 'open-bookmark',
    removeBookmark = 'remove-bookmark',
    delete = 'delete', // public url delete
    downloadScan = 'download-scan',
    reportAbuse = 'report-abuse',
}

export class ContextMenu {
    protected readonly driver: PageDriver;

    readonly leaveShareButton: PageLocator;

    constructor(driver: PageDriver) {
        this.driver = driver;
        this.leaveShareButton = driver.root.getByTestId('shared-with-me-leave');
    }

    contextMenuButton(button: ContextMenuButtons): PageLocator {
        return this.driver.root.getByTestId(`context-menu-${button}`);
    }

    async click(button: ContextMenuButtons) {
        await this.contextMenuButton(button).click();
    }

    async openShareModal() {
        await this.click(ContextMenuButtons.shareLink);
    }

    async leaveShare() {
        await this.leaveShareButton.click();
    }

    /**
     * Closes the open menu without choosing anything. A click on "empty space" can land on one of its buttons: below a
     * one-row list, the menu covers the spot `FileBrowser.clickEmptySpace` clicks
     */
    async close() {
        await this.driver.actions.pressKey('Escape');
        await this.driver.expect.hidden(
            this.driver.actions.css(this.driver.root, '[data-testid^="context-menu-"]').first(),
            { message: 'Context menu should be closed' }
        );
    }

    async verifyButton(
        button: ContextMenuButtons,
        buttonText: string,
        { visible }: { visible: boolean } = { visible: true }
    ) {
        const buttonToBeVerified = this.contextMenuButton(button);
        if (visible) {
            await this.driver.expect.visible(buttonToBeVerified, { message: `Button ${button}, should be visible` });
            await this.driver.expect.text(buttonToBeVerified, buttonText, {
                message: `Button ${button}, should have correct text`,
            });
        } else {
            await this.driver.expect.hidden(buttonToBeVerified, { message: `Button ${button}, should not be visible` });
        }
    }

    /** Whatever its text. */
    async verifyButtonVisible(button: ContextMenuButtons, { visible }: { visible: boolean } = { visible: true }) {
        const message = `${button} should be ${visible ? 'visible' : 'hidden'}`;
        await (visible
            ? this.driver.expect.visible(this.contextMenuButton(button), { message })
            : this.driver.expect.hidden(this.contextMenuButton(button), { message }));
    }
}
