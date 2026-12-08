import type { PageDriver, PageLocator } from './driver';

export enum ToolbarButtons {
    details = 'details',
    rename = 'rename',
    download = 'download',
    createNewFolder = 'new-folder',
    createNewDocument = 'new-document',
    uploadFolder = 'upload-folder',
    uploadFile = 'upload-file',
    uploadPhoto = 'photos-upload',
    preview = 'preview',
    shareLinkViaModal = 'share-via-link',
    shareLink = 'share-link',
    stopShare = 'button-stop-sharing',
    moveToTrash = 'trash',
    moveTo = 'move',
    copy = 'copy',
    openInDocs = 'open-document',
    newSheet = 'new-sheet',
    restore = 'restore',
    permanentlyDelete = 'delete',
    layout = 'layout',
    leaveShare = 'shared-with-me-leave',
    openBookmark = 'open-bookmark',
    removeBookmark = 'delete-bookmark',
    downloadAlbumPhoto = 'download-selection',
    downloadAlbum = 'download-album',
    shareAlbum = 'share-album',
    setAlbumCoverPhoto = 'set-as-cover',
    shareAlbumPhoto = 'share-link',
    removeAlbumPhoto = 'remove-album-photos',
    addPhotoToAlbum = 'add-to-album',
    albumViewNewAlbum = 'new-album',
    albumMoreOptions = 'album-more-options',
    albumSavePhoto = 'save-photo',
    albumShareMultiple = 'share-multiple',
    albumsGoBack = 'go-back',
    albumsTab = 'albums-tab',
    photosTab = 'photos-tab',
    photosClearSelection = 'clear-selection',
    reportAbuse = 'report-abuse',
}

export class Toolbar {
    protected readonly driver: PageDriver;

    private readonly toolbar: PageLocator;
    /** The toolbar row of Photos and Albums, which holds the tabs and the album actions. */
    readonly photosMainToolbar: PageLocator;

    constructor(driver: PageDriver) {
        this.driver = driver;
        this.toolbar = driver.root.getByRole('navigation', { name: 'Toolbar' });
        this.photosMainToolbar = driver.actions.css(driver.root, '.toolbar-row');
    }

    protected getButton(button: ToolbarButtons): PageLocator {
        return this.driver.root.getByTestId(`toolbar-${button}`);
    }

    isButtonVisible(button: ToolbarButtons) {
        return this.driver.actions.isVisible(this.getButton(button));
    }

    async click(button: ToolbarButtons) {
        await this.getButton(button).click();
    }

    async openShareModal() {
        await this.click(ToolbarButtons.shareLink);
    }

    async openMoveModal() {
        await this.click(ToolbarButtons.moveTo);
    }

    async waitForPhotosButton() {
        await this.driver.expect.visible(this.getButton(ToolbarButtons.uploadPhoto), {
            message: 'Upload photo button should be visible',
        });
    }

    /** `layout`: `Grid` or `List`. */
    async switchLayout(layout: string) {
        const text = await this.driver.actions.textContent(this.getButton(ToolbarButtons.layout));
        if (!text) {
            throw new Error('Text of layout button should not be empty');
        }
        if (!text.includes(layout)) {
            await this.click(ToolbarButtons.layout);
        }
    }

    async verifyToolbarNotVisible() {
        await this.driver.expect.hidden(this.toolbar, { message: 'Toolbar should be hidden' });
    }

    async verifyAlbumsTabVisible() {
        await this.driver.expect.visible(this.getButton(ToolbarButtons.albumsTab), {
            message: 'Albums tab should be visible',
        });
    }

    async verifyPhotosTabVisible() {
        await this.driver.expect.visible(this.getButton(ToolbarButtons.photosTab), {
            message: 'Photos tab should be visible',
        });
    }

    async verifyTabSelected(tab: 'Photos' | 'Albums') {
        await this.driver.expect.visible(
            this.driver.root.getByRole('button', { name: tab, exact: true, pressed: true }),
            { message: `${tab} should be selected` }
        );
    }

    async selectPhotosAlbumsTab(tab: 'Photos' | 'Albums') {
        await this.driver.actions.step(`Navigating to ${tab} tab`, async () => {
            await this.verifyTabSelected(tab === 'Albums' ? 'Photos' : 'Albums');
            await this.driver.root.getByRole('button', { name: tab, exact: true }).click();
            await this.verifyTabSelected(tab);
        });
    }

    async verifyActionCount(value: number | ToolbarButtons[]) {
        const count = typeof value === 'number' ? value : value.length;
        const path = this.driver.actions.path();
        // Photos and Albums have actions in their toolbar row too.
        const selector =
            path.includes('photos') || path.includes('albums')
                ? '.toolbar button, .toolbar-row button'
                : '.toolbar button';
        await this.driver.expect.count(this.driver.actions.css(this.driver.root, selector), count, {
            message: 'Should have correct toolbar buttons count',
            timeout: 500,
        });
    }

    async verifyLayoutButtonDisplayed() {
        await this.driver.expect.visible(this.getButton(ToolbarButtons.layout), {
            message: 'Layout button should be displayed',
        });
    }

    async verifySingleButtonState({
        button,
        enabled = true,
        visible,
        timeout = 1000,
    }: {
        button: ToolbarButtons;
        enabled?: boolean;
        visible: boolean;
        timeout?: number;
    }) {
        const buttonLocator = this.getButton(button);
        const message = `${button} button should be ${visible ? 'visible' : 'hidden'}`;
        if (!visible) {
            await this.driver.expect.hidden(buttonLocator, { message, timeout });
            return;
        }
        await this.driver.expect.visible(buttonLocator, { message, timeout });
        await this.driver.expect.enabled(buttonLocator, enabled, {
            message: `${button} button should be ${enabled ? 'enabled' : 'disabled'}`,
            timeout,
        });
    }

    /**
     * Used to verify multiple buttons at once. If need to verify one specific button, try {@link verifySingleButtonState}
     */
    async verifyButtonsState({
        buttons,
        enabled,
        visible,
    }: {
        buttons: ToolbarButtons[];
        enabled: boolean;
        visible: boolean;
    }) {
        for (const button of buttons) {
            await this.verifySingleButtonState({ button, visible, enabled });
        }
        await this.verifyRemainingButtonsHidden(buttons);
    }

    private async verifyRemainingButtonsHidden(buttonsToExclude: ToolbarButtons[]) {
        const buttonsToBeAbsent = Object.values(ToolbarButtons).filter((button) => !buttonsToExclude.includes(button));
        for (const button of buttonsToBeAbsent) {
            await this.driver.expect.hidden(this.getButton(button), {
                message: `${button} button should be hidden`,
                timeout: 500,
            });
        }
    }
}
