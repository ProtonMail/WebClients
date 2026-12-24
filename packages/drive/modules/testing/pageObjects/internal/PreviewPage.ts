import { BasePage } from './BasePage';
import type { Notifications } from './Notifications';
import { MimeType, PreviewType } from './constants';
import type { PageDriver, PageLocator } from './driver';

export class PreviewPage extends BasePage {
    readonly fileName: PageLocator;
    readonly filePreview: PageLocator;
    readonly date: PageLocator;
    readonly closeButton: PageLocator;
    readonly nextButton: PageLocator;
    readonly previousButton: PageLocator;
    readonly restoreButton: PageLocator;
    readonly detailsButton: PageLocator;
    readonly downloadButton: PageLocator;
    readonly unsupportedFileImage: PageLocator;
    readonly unsupportedText: PageLocator;
    readonly downloadUnsupportedButton: PageLocator;
    readonly setAlbumCover: PageLocator;
    readonly loader: PageLocator;
    readonly previewPlaceOf: PageLocator;
    readonly container: PageLocator;
    readonly shareButton: PageLocator;
    readonly video: PageLocator;

    constructor(driver: PageDriver, notifications: Notifications) {
        super(driver, notifications);
        const { root, actions } = driver;

        this.fileName = root.getByTestId('file-preview:file-name');
        this.filePreview = root.getByTestId('file-preview');
        this.date = root.getByTestId('file-preview:date');
        this.previousButton = root.getByTestId('file-preview:navigation:prev');
        this.nextButton = root.getByTestId('file-preview:navigation:next');
        this.restoreButton = root.getByTestId('file-preview:actions:restore');
        this.detailsButton = root.getByTestId('file-preview:actions:details');
        this.downloadButton = root.getByTestId('file-preview:actions:download');
        this.closeButton = root.getByTestId('preview:button:close');
        this.unsupportedFileImage = root.getByTestId('file-preview:unsupported-preview-image');
        this.unsupportedText = root.getByTestId('file-preview:unsupported-preview-text');
        this.downloadUnsupportedButton = actions.css(root, '.file-preview-container button');
        this.setAlbumCover = root.getByTestId('file-preview:actions:selectcover');
        this.loader = actions.css(root, 'p >> text=Loading preview');
        this.previewPlaceOf = actions.css(root, '.justify-space-between .mx-2');
        this.container = actions.css(root, '.file-preview-container');
        this.shareButton = root.getByTestId('file-preview:actions:share');
        this.video = actions.css(root, 'video');
    }

    /** The UI part of the e2e `hasMounted`: the preview finished loading. */
    async hasMounted() {
        await this.fileBrowser.waitToFinishLoading(20_000);
        await this.dismissSpotlight();
    }

    async openVideoDiagnostics() {
        await this.driver.root.getByRole('button', { name: 'Video diagnostics' }).click();
    }

    async expandVideoPerformance() {
        await this.driver.root.getByRole('button', { name: 'Performance' }).click();
        await this.driver.expect.visible(this.driver.root.getByText('System CPU pressure'));
    }

    async closeVideoDiagnostics() {
        await this.driver.actions.pressKey('Escape');
        await this.driver.expect.hidden(this.driver.root.getByRole('button', { name: 'Download logs' }));
        await this.driver.expect.visible(this.filePreview);
    }

    async verifyVideoDiagnosticsHidden() {
        await this.driver.expect.hidden(this.driver.root.getByRole('button', { name: 'Video diagnostics' }));
    }

    async verifyVideoLogExportAvailable() {
        await this.driver.expect.visible(this.driver.root.getByRole('button', { name: 'Download logs' }));
    }

    async downloadVideoLogs() {
        await this.driver.root.getByRole('button', { name: 'Download logs' }).click();
    }

    async close() {
        await this.closeButton.click();
        await this.driver.expect.hidden(this.closeButton, {
            message: 'Close button should be hidden, i.e. preview closed',
        });
    }

    async verifyClosed() {
        await this.driver.expect.hidden(this.filePreview, { message: 'Preview screen should not be shown' });
    }

    async downloadUnsupported() {
        await this.downloadUnsupportedButton.click();
    }

    async download() {
        await this.downloadButton.click();
    }

    async details() {
        await this.detailsButton.click();
    }

    async restore() {
        await this.restoreButton.click();
    }

    async next() {
        await this.nextButton.click();
        await this.hasMounted();
    }

    async previous() {
        await this.previousButton.click();
        await this.hasMounted();
    }

    async nextViaKeyboard() {
        await this.driver.actions.pressKey('ArrowRight');
        await this.hasMounted();
    }

    async previousViaKeyboard() {
        await this.driver.actions.pressKey('ArrowLeft');
        await this.hasMounted();
    }

    async closeViaKeyboard() {
        await this.driver.actions.pressKey('Escape');
    }

    async verifyPreviewText(itemName: string, { timeout }: { timeout?: number } = {}) {
        await this.driver.expect.text(this.fileName, itemName, {
            message: 'Should have correct preview text',
            timeout,
        });
    }

    async verifyMime(type: string) {
        const { root, actions } = this.driver;
        if (type === PreviewType.pdf) {
            await this.driver.expect.attached(actions.css(root, `.file-preview > [type="${MimeType.pdf}"]`), true, {
                message: 'Correct element should be attached',
            });
        } else {
            await this.driver.expect.attached(actions.css(root, `.file-preview-${type}`).first(), true, {
                message: 'Correct preview type should be present',
            });
        }
    }

    async clickShareButton() {
        await this.shareButton.click();
    }

    async clickSetAlbumCover() {
        await this.setAlbumCover.click();
    }

    async verifyShareBrokenPreview(previewText: string) {
        await this.driver.expect.visible(this.unsupportedFileImage, {
            message: 'Unsupported image file should be visible',
        });
        await this.driver.expect.text(this.unsupportedText, previewText, {
            message: 'Unsupported image text should be present',
        });
    }

    async verifyImagePreview(imageName: string) {
        const image = this.container.getByRole('img').first();
        await this.driver.expect.visible(image, { message: 'Image preview should be visible' });
        await this.driver.expect.attribute(image, 'alt', new RegExp(imageName), {
            message: 'Image should have correct attribute',
        });
        await this.driver.expect.attribute(image, 'src', /blob:https?:\/\//, {
            message: 'Thumbnail should be present',
        });
    }

    async verifyTxtPreview(editable: boolean = true) {
        await this.driver.expect.visible(this.container, { message: 'Txt preview container should be present' });
        await this.driver.expect.attribute(
            this.driver.actions.css(this.container, editable ? 'textarea' : 'div'),
            'class',
            'file-preview-text',
            { message: 'Txt preview container editable area should have correct attribute' }
        );
    }

    async verifyDocxPreview() {
        const docx = this.driver.actions.css(this.container, '.docx');
        await this.driver.expect.visible(docx, { message: 'Docs preview container should be present' });
        await this.driver.expect.attribute(this.driver.actions.css(docx, 'p'), 'class', 'docx_title', {
            message: 'Docs preview container should have correct attribute',
        });
    }

    async verifyBrokenPreview(previewText: string) {
        const { expect } = this.driver;
        await expect.visible(this.unsupportedFileImage, { message: 'Unsupported file image should be visible' });
        await expect.attribute(this.unsupportedFileImage, 'alt', 'Unsupported file', {
            message: 'Unsupported file image should have correct attribute',
        });
        await expect.visible(this.downloadUnsupportedButton, { message: 'Download button should be visible' });
        await expect.text(this.unsupportedText, previewText, { message: 'Should have correct unsupported image text' });
    }

    async verifyDate() {
        // Kept for versioning purpose, ex: May 15, 2023, 4:00 PM
        // /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) [0-3]?[0-9], \d{4}, (1[0-2]|0?[1-9]):[0-5][0-9] (AM|PM)$/
        // this will be used until we get the versions created from BE
        const tmpRegex = /(1[0-2]|0?[1-9]):[0-5][0-9] (AM|PM)$/;
        const date = (await this.driver.actions.textContent(this.date)) ?? '';
        if (!tmpRegex.test(date)) {
            throw new Error(`Date text "${date}" should match regex pattern ${tmpRegex}`);
        }
    }

    private async verifyBtnState(element: PageLocator) {
        await this.driver.expect.enabled(element, true, { message: 'Button should be enabled' });
        await this.driver.expect.visible(element, { message: 'Button should be visible' });
    }

    async verifyDownloadButtonState() {
        await this.verifyBtnState(this.downloadButton);
    }

    async verifyShareButtonState() {
        await this.verifyBtnState(this.shareButton);
    }

    async verifyDetailsButtonState() {
        await this.verifyBtnState(this.detailsButton);
    }
}
